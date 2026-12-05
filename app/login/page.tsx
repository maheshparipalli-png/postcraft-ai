"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/supabase/auth-redirect";

export default function LoginPage() {
  const router = useRouter();

  const [isSignUp, setIsSignUp] = useState(true);

  useEffect(() => {
    const mode = new URLSearchParams(window.location.search).get("mode");
    if (mode === "signin") setIsSignUp(false);
    else if (mode === "signup") setIsSignUp(true);
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"normal" | "error">("normal");
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);

  function getNextPath() {
    const next = new URLSearchParams(window.location.search).get("next");
    return safeNextPath(next, window.location.origin);
  }

  function getAuthCallbackUrl() {
    // Derive the callback from the active app origin, never the Supabase Site URL.
    // Keep local development pinned to localhost so an OAuth fallback cannot
    // silently send a local test session to the production website.
    const hostname = window.location.hostname;
    const appOrigin =
      process.env.NODE_ENV === "development" &&
      (hostname === "localhost" || hostname === "127.0.0.1")
        ? `${window.location.protocol}//${hostname}${window.location.port ? `:${window.location.port}` : ""}`
        : window.location.origin;
    const callback = new URL("/auth/callback", appOrigin);
    callback.searchParams.set("next", getNextPath());
    return callback.toString();
  }

  function showMessage(value: string, tone: "normal" | "error" = "normal") {
    setMessage(value);
    setMessageTone(tone);
  }

  function switchMode(signUp: boolean) {
    setIsSignUp(signUp);
    setResetMode(false);
    setResetSent(false);
    setConfirmationPending(false);
    showMessage("");
  }

  async function handleGoogleLogin() {
    setLoading(true);
    showMessage("");

    try {
      const supabase = createClient();
      const redirectTo = getAuthCallbackUrl();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          // Inspect the generated OAuth URL before navigating. This prevents
          // Supabase's project Site URL from silently taking over local testing.
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (!data.url) throw new Error("Google sign-in did not return an authorization URL.");

      const authorizationUrl = new URL(data.url);
      const actualRedirect = authorizationUrl.searchParams.get("redirect_to");
      if (!actualRedirect || new URL(actualRedirect).href !== new URL(redirectTo).href) {
        throw new Error(
          `Google sign-in returned an unexpected callback. Expected ${redirectTo}, received ${actualRedirect || "no redirect_to parameter"}.`,
        );
      }

      window.location.assign(data.url);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Unable to continue with Google. Please try again.", "error");
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    if (!email.trim()) {
      showMessage("Enter your email address first.", "error");
      return;
    }

    setLoading(true);
    showMessage("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: getAuthCallbackUrl(),
        },
      });

      if (error) {
        showMessage(error.message, "error");
      } else {
        showMessage("A new confirmation email has been requested. Check your inbox and junk folder.");
      }
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Unable to resend the confirmation email. Please try again.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    if (!email.trim()) {
      showMessage("Enter your email address first.", "error");
      return;
    }

    setLoading(true);
    showMessage("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/update-password`,
      });

      if (error) {
        showMessage(error.message, "error");
      } else {
        setResetSent(true);
        showMessage("If an account exists for that email, we sent a password-reset link.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    showMessage("");

    try {
      const supabase = createClient();

      if (resetMode) {
        await handlePasswordReset();
        return;
      }

      const result = isSignUp
        ? await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              emailRedirectTo: getAuthCallbackUrl(),
            },
          })
        : await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

      if (result.error) {
        showMessage(result.error.message, "error");
        return;
      }

      if (isSignUp) {
        const existingAccount = Boolean(
          result.data.user &&
            Array.isArray(result.data.user.identities) &&
            result.data.user.identities.length === 0,
        );

        if (existingAccount) {
          setConfirmationPending(false);
          setIsSignUp(false);
          showMessage("An account already exists with this email. Switch to Sign in to continue.");
          return;
        }

        if (result.data.session) {
          router.push(getNextPath());
          router.refresh();
          return;
        }

        setConfirmationPending(true);
        showMessage("Account created. Check your email and click the confirmation link.");
      } else {
        router.push(getNextPath());
        router.refresh();
      }
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Unable to complete sign-in. Please try again.", "error");
    } finally {
      setLoading(false);
    }
  }

  const title = resetMode ? "Reset your password" : isSignUp ? "Create your account" : "Welcome back";
  const description = resetMode
    ? "Enter your account email and we will send a secure reset link."
    : "Save your ideas and return to your editorial workspace.";

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <section className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-neutral-950">
        <p className="text-sm font-medium text-neutral-500">PostCraft AI</p>

        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">{description}</p>

        {!resetMode && (
          <>
            <div className="mt-6 grid grid-cols-2 gap-2 rounded-lg bg-black/5 p-1 dark:bg-white/10">
              <button type="button" onClick={() => switchMode(true)} className={`rounded-md px-3 py-2 text-sm font-medium ${isSignUp ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500"}`}>
                Create account
              </button>
              <button type="button" onClick={() => switchMode(false)} className={`rounded-md px-3 py-2 text-sm font-medium ${!isSignUp ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500"}`}>
                Sign in
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-black/15 px-4 py-3 text-sm font-medium hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white font-bold text-blue-600">G</span>
              Continue with Google
            </button>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              <span className="text-xs text-neutral-500">OR</span>
              <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-medium">
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-black/20 dark:border-white/15"
            />
          </label>

          {!resetMode && (
            <label className="block text-sm font-medium">
              Password
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-2 w-full rounded-lg border border-black/15 bg-transparent px-3 py-2.5 outline-none focus:ring-2 focus:ring-black/20 dark:border-white/15"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={loading || (resetMode && resetSent)}
            className="w-full rounded-lg bg-black px-4 py-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {loading ? "Please wait..." : resetMode ? "Send reset link" : isSignUp ? "Create account" : "Sign in"}
          </button>
        </form>

        {message && (
          <p className={`mt-4 text-sm ${messageTone === "error" ? "text-red-700" : "text-neutral-600 dark:text-neutral-300"}`} role={messageTone === "error" ? "alert" : "status"}>
            {message}
          </p>
        )}

        {!resetMode && !isSignUp && (
          <button type="button" onClick={() => { setResetMode(true); setResetSent(false); showMessage(""); }} className="mt-4 text-sm font-medium underline underline-offset-4">
            Forgot your password?
          </button>
        )}

        {!resetMode && confirmationPending && (
          <button type="button" onClick={handleResendConfirmation} disabled={loading} className="mt-4 block text-sm font-medium underline underline-offset-4 disabled:opacity-50">
            Resend confirmation email
          </button>
        )}

        <div className="mt-6 text-center text-sm text-neutral-600 dark:text-neutral-300">
          {resetMode ? (
            <button type="button" onClick={() => switchMode(false)} className="font-medium text-black underline underline-offset-4 dark:text-white">
              Back to sign in
            </button>
          ) : isSignUp ? (
            <>Already have an account? <button type="button" onClick={() => switchMode(false)} className="font-medium text-black underline underline-offset-4 dark:text-white">Sign in</button></>
          ) : (
            <>Don&apos;t have an account? <button type="button" onClick={() => switchMode(true)} className="font-medium text-black underline underline-offset-4 dark:text-white">Sign up</button></>
          )}
        </div>
      </section>
    </main>
  );
}
