"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type NavLink = { label: string; href: string; exact?: boolean };

const navigationGroups: Array<{ label: string; links: NavLink[] }> = [
  { label: "Discover", links: [
    { label: "Discover", href: "/", exact: true },
    { label: "Idea Radar V2", href: "/ideas-v2" },
    { label: "Trends", href: "/trends" },
  ] },
  { label: "Create", links: [
    { label: "Angle Studio", href: "/angle-studio" },
    { label: "Write", href: "/create" },
    { label: "Statement Studio", href: "/statement-studio" },
    { label: "CommentCraft", href: "/comment" },
  ] },
  { label: "Visuals", links: [
    { label: "PostCard", href: "/postcard-v2" },
    { label: "Video Studio", href: "/video" },
    { label: "AI Visual Explainer", href: "/visual-explainer" },
    { label: "Carousel Ideas", href: "/carousel-ideas" },
    { label: "Carousel Studio", href: "/carousels" },
  ] },
];
const workspaceLink: NavLink = { label: "Workspace", href: "/workspace" };

function isActive(pathname: string, link: NavLink) {
  return link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(link.href + "/");
}

function groupIsActive(pathname: string, links: NavLink[]) {
  return links.some(link => isActive(pathname, link));
}

export default function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [trialLabel, setTrialLabel] = useState("");
  const [linkedinConnected, setLinkedinConnected] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);
  const adminRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    let loadedUserId: string | undefined;
    let authTimer: ReturnType<typeof setTimeout> | undefined;
    const supabase = createClient();

    async function loadAuth() {
      const currentRequest = ++requestId;
      const isCurrent = () => active && currentRequest === requestId;
      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!isCurrent()) return;
        if (loadedUserId !== user?.id) {
          setIsAdmin(false);
          setAdminOpen(false);
          setLinkedinConnected(false);
          setTrialLabel("");
        }
        loadedUserId = user?.id;
        setSignedIn(Boolean(user));
        setUserEmail(user?.email ?? "");

        if (user) {
          const [{ data: profile }, linkedinResponse, billingResponse] = await Promise.all([
            supabase.from("profiles").select("role,account_status").eq("user_id", user.id).maybeSingle(),
            fetch("/api/linkedin/status", { cache: "no-store" }),
            fetch("/api/billing/status", { cache: "no-store" }),
          ]);

          if (!isCurrent()) return;

          const activeAdmin = profile?.account_status === "active" && (profile.role === "admin" || profile.role === "super_admin");
          setIsAdmin(activeAdmin);
          if (!activeAdmin) setAdminOpen(false);

          const linkedin = await linkedinResponse.json().catch(() => ({}));
          const billing = await billingResponse.json().catch(() => ({}));
          if (!isCurrent()) return;
          setLinkedinConnected(Boolean(linkedin?.connected));
          if (activeAdmin) {
            setTrialLabel("Admin access");
          } else if (billing?.status === "trialing" && billing?.subscription?.trial_ends_at) {
            const days = Math.max(
              0,
              Math.ceil((new Date(billing.subscription.trial_ends_at).getTime() - Date.now()) / 86400000),
            );
            setTrialLabel(days === 1 ? "1 day left" : `${days} days left`);
          } else if (billing?.status === "grace") {
            setTrialLabel("Grace period");
          } else if (billing?.status === "active") {
            setTrialLabel("Pro");
          } else if (billing?.status === "expired") {
            setTrialLabel("Trial ended");
          } else {
            setTrialLabel("Start trial");
          }
        } else {
          setIsAdmin(false);
          setAdminOpen(false);
          setLinkedinConnected(false);
          setTrialLabel("");
        }
      } catch {
        if (isCurrent()) {
          setIsAdmin(false);
          setAdminOpen(false);
          setLinkedinConnected(false);
          setTrialLabel("");
        }
      } finally {
        if (isCurrent()) setAuthReady(true);
      }
    }

    void loadAuth();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      if (!session || loadedUserId !== session.user.id) {
        ++requestId;
        setIsAdmin(false);
        setAdminOpen(false);
        setLinkedinConnected(false);
        setTrialLabel("");
        setSignedIn(Boolean(session));
        setUserEmail(session?.user.email ?? "");
      }
      if (authTimer) clearTimeout(authTimer);
      // Do not perform Supabase requests inside its synchronous auth callback.
      authTimer = setTimeout(() => { void loadAuth(); }, 0);
    });
    return () => {
      active = false;
      if (authTimer) clearTimeout(authTimer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!accountOpen && !helpOpen && !adminOpen) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (accountOpen && accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (helpOpen && helpRef.current && !helpRef.current.contains(target)) {
        setHelpOpen(false);
      }
      if (adminOpen && adminRef.current && !adminRef.current.contains(target)) {
        setAdminOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountOpen(false);
        setHelpOpen(false);
        setAdminOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountOpen, helpOpen, adminOpen]);

  useEffect(() => {
    function closeNavigationGroups(event: MouseEvent) {
      document.querySelectorAll<HTMLDetailsElement>("details[data-navigation-group][open]").forEach(group => {
        if (!group.contains(event.target as Node)) group.open = false;
      });
    }
    function closeNavigationGroupsOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        document.querySelectorAll<HTMLDetailsElement>("details[data-navigation-group][open]").forEach(group => { group.open = false; });
      }
    }
    document.addEventListener("mousedown", closeNavigationGroups);
    document.addEventListener("keydown", closeNavigationGroupsOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeNavigationGroups);
      document.removeEventListener("keydown", closeNavigationGroupsOnEscape);
    };
  }, []);

  if (pathname === "/login") return null;

  const helpActive = pathname === "/help" || pathname.startsWith("/help/");
  const accountActive = pathname === "/billing";

  async function signOut() {
    setSigningOut(true);
    setIsAdmin(false);
    setAdminOpen(false);
    const supabase = createClient();
    await supabase.auth.signOut({ scope: "local" });
    setSignedIn(false);
    setMobileOpen(false);
    router.push("/login");
    router.refresh();
  }

  async function disconnectLinkedIn() {
    await fetch("/api/linkedin/disconnect", { method: "POST" });
    setLinkedinConnected(false);
    setMobileOpen(false);
    router.refresh();
  }

  return (
    <header className="postcraft-site-nav sticky top-0 z-50 border-b border-neutral-300/80 bg-[#f7f6f2]/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex min-h-16 items-center justify-between gap-4">
          <Link href="/" onClick={() => setMobileOpen(false)} className="shrink-0 font-serif text-[21px] font-semibold tracking-[-0.04em] text-neutral-950">
            POSTCRAFT
          </Link>

          {!authReady || signedIn ? (
            <div className="hidden min-w-0 flex-wrap justify-end items-center gap-2 lg:flex">
              {trialLabel && (
                <Link href="/billing" className="rounded-full border border-neutral-300 px-3 py-2 text-[10px] font-medium text-neutral-600 hover:border-neutral-900 hover:text-neutral-950">
                  {trialLabel}
                </Link>
              )}

              <nav className="flex min-w-0 flex-wrap justify-end items-center gap-1 py-2" aria-label="Primary navigation">
                {navigationGroups.map(group => {
                  const active = groupIsActive(pathname, group.links);
                  return <details key={group.label} name="primary-navigation" data-navigation-group className="group relative">
                    <summary className={active
                      ? "list-none cursor-pointer rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white"
                      : "list-none cursor-pointer rounded-full px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950"}>
                      {group.label}<span className="ml-1 text-[10px]">⌄</span>
                    </summary>
                    <div className="absolute left-0 top-full z-50 mt-2 min-w-48 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg">
                      {group.links.map(link => <Link key={link.href} href={link.href} onClick={event => { const menu = event.currentTarget.closest("details"); if (menu) menu.open = false; }} className={isActive(pathname, link)
                        ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold text-neutral-950"
                        : "block rounded-lg px-3 py-2.5 text-xs text-neutral-700 hover:bg-neutral-50"}>{link.label}</Link>)}
                    </div>
                  </details>;
                })}
                <Link href={workspaceLink.href} className={isActive(pathname, workspaceLink)
                  ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white"
                  : "rounded-full px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950"}>{workspaceLink.label}</Link>

                <div ref={helpRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={helpOpen}
                    aria-haspopup="menu"
                    onClick={() => {
                      setHelpOpen((open) => !open);
                      setAccountOpen(false);
                    }}
                    className={helpActive || helpOpen
                      ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white"
                      : "rounded-full px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950"}
                  >
                    Help <span className="ml-1 text-[10px]">{helpOpen ? "⌃" : "⌄"}</span>
                  </button>
                  {helpOpen && (
                    <div className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg" role="menu">
                      <Link href="/help" onClick={() => setHelpOpen(false)} className={pathname === "/help" ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>Help Center</Link>
                      <Link href="/help/contact" onClick={() => setHelpOpen(false)} className={pathname === "/help/contact" ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>Contact Support</Link>
                    </div>
                  )}
                </div>

                <div ref={accountRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    onClick={() => setAccountOpen((open) => !open)}
                    className={accountActive || accountOpen
                      ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white"
                      : "rounded-full px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950"}
                  >
                    Account <span className="ml-1 text-[10px]">{accountOpen ? "⌃" : "⌄"}</span>
                  </button>
                  {accountOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg" role="menu">
                    <div className="px-3 py-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Signed in as</div>
                      <div className="mt-1 truncate text-xs font-medium text-neutral-800" title={userEmail}>{userEmail || "Signed-in user"}</div>
                    </div>
                    <Link href="/billing" className={pathname === "/billing" ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>
                      Billing
                      <span className="mt-0.5 block text-[10px] font-normal text-neutral-500">Plan &amp; trial</span>
                    </Link>

                    <div className="my-1 border-t border-neutral-100" />

                    {linkedinConnected ? (
                      <div className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5">
                        <span className="text-xs font-medium text-neutral-800">LinkedIn Connected</span>
                        <button type="button" onClick={() => { void disconnectLinkedIn(); setAccountOpen(false); }} className="text-[10px] text-neutral-500 hover:text-neutral-950">
                          Disconnect
                        </button>
                      </div>
                    ) : (
                      <Link href="/api/linkedin/connect" prefetch={false} className="block rounded-lg px-3 py-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                        Connect LinkedIn
                        <span className="mt-0.5 block text-[10px] font-normal text-neutral-500">Enable LinkedIn publishing</span>
                      </Link>
                    )}

                    <div className="my-1 border-t border-neutral-100" />

                    <button
                      type="button"
                      onClick={() => { void signOut(); setAccountOpen(false); }}
                      disabled={signingOut}
                      className="block w-full rounded-lg px-3 py-2.5 text-left text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                    >
                      {signingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                  )}
                </div>

                {isAdmin && (
                  <div ref={adminRef} className="relative">
                    <button type="button" aria-expanded={adminOpen} aria-haspopup="menu"
                      onClick={() => {
                        setAdminOpen((open) => !open);
                        setHelpOpen(false);
                        setAccountOpen(false);
                      }}
                      className={pathname.startsWith("/admin") || adminOpen
                        ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white"
                        : "rounded-full px-3.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950"}>
                      Admin <span className="ml-1 text-[10px]">{adminOpen ? "⌃" : "⌄"}</span>
                    </button>
                    {adminOpen && (
                      <div className="absolute right-0 top-full mt-2 w-52 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg" role="menu">
                        <Link href="/admin" onClick={() => setAdminOpen(false)} className={pathname === "/admin" ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>Control room<span className="mt-0.5 block text-[10px] font-normal text-neutral-500">System overview</span></Link>
                        <Link href="/admin/users" onClick={() => setAdminOpen(false)} className={pathname.startsWith("/admin/users") ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>Users<span className="mt-0.5 block text-[10px] font-normal text-neutral-500">Accounts &amp; billing</span></Link>
                        <Link href="/admin/ai-settings" onClick={() => setAdminOpen(false)} className={pathname.startsWith("/admin/ai-settings") ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>AI configuration<span className="mt-0.5 block text-[10px] font-normal text-neutral-500">Text and image providers</span></Link>
                        <Link href="/admin/audit" onClick={() => setAdminOpen(false)} className={pathname.startsWith("/admin/audit") ? "block rounded-lg bg-neutral-100 px-3 py-2.5 text-xs font-semibold" : "block rounded-lg px-3 py-2.5 text-xs hover:bg-neutral-50"}>Audit log<span className="mt-0.5 block text-[10px] font-normal text-neutral-500">Privileged actions</span></Link>
                      </div>
                    )}
                  </div>
                )}
              </nav>
            </div>
          ) : (
            <div className="hidden items-center gap-4 lg:flex">
              <Link href="/login?mode=signin" className="text-xs font-medium text-neutral-600 hover:text-neutral-950">Sign in</Link>
              <Link href="/login?mode=signup" className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white">Start free trial</Link>
            </div>
          )}

          <button
            type="button"
            className="rounded-full border border-neutral-300 px-3 py-2 text-xs font-medium lg:hidden"
            aria-expanded={mobileOpen}
            aria-controls="postcraft-mobile-navigation"
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? "Close" : "Menu"}
          </button>
        </div>

        {mobileOpen && (
          <div id="postcraft-mobile-navigation" className="border-t border-neutral-200 py-3 lg:hidden">
            {!authReady || signedIn ? (
              <nav className="grid gap-1" aria-label="Mobile navigation">
                {navigationGroups.map(group => <details key={group.label} name="primary-navigation" data-navigation-group className="rounded-lg border border-neutral-200">
                  <summary className={groupIsActive(pathname, group.links) ? "list-none cursor-pointer rounded-lg bg-neutral-100 px-3 py-2.5 text-sm font-semibold text-neutral-900" : "list-none cursor-pointer rounded-lg px-3 py-2.5 text-sm font-medium text-neutral-700"}>{group.label}</summary>
                  <div className="grid gap-1 border-t border-neutral-100 p-1.5">
                    {group.links.map(link => <Link key={link.href} href={link.href} onClick={event => { const menu = event.currentTarget.closest("details"); if (menu) menu.open = false; setMobileOpen(false); }} className={isActive(pathname, link) ? "rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white" : "rounded-md px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100"}>{link.label}</Link>)}
                  </div>
                </details>)}
                <Link href={workspaceLink.href} onClick={() => setMobileOpen(false)} className={isActive(pathname, workspaceLink) ? "rounded-lg bg-neutral-900 px-3 py-2.5 text-sm font-medium text-white" : "rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>{workspaceLink.label}</Link>

                <div className="mt-2 border-t border-neutral-200 pt-2">
                  <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Account</div>
                  <div className="px-3 py-2.5"><div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Signed in as</div><div className="mt-1 truncate text-sm font-medium text-neutral-800" title={userEmail}>{userEmail || "Signed-in user"}</div></div>
                  <Link href="/billing" onClick={() => setMobileOpen(false)} className={pathname === "/billing" ? "block rounded-lg bg-neutral-900 px-3 py-2.5 text-sm text-white" : "block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>Billing</Link>

                  {linkedinConnected ? (
                    <button type="button" onClick={disconnectLinkedIn} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-neutral-700 hover:bg-neutral-100">
                      LinkedIn Connected · Disconnect
                    </button>
                  ) : (
                    <Link href="/api/linkedin/connect" prefetch={false} onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100">
                      Connect LinkedIn
                    </Link>
                  )}

                  {isAdmin && (
                    <div className="mt-2 border-t border-neutral-200 pt-2">
                      <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Admin</div>
                      <Link href="/admin" onClick={() => setMobileOpen(false)} className={pathname === "/admin" ? "block rounded-lg bg-neutral-900 px-3 py-2.5 text-sm text-white" : "block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>Control room</Link>
                      <Link href="/admin/users" onClick={() => setMobileOpen(false)} className={pathname.startsWith("/admin/users") ? "block rounded-lg bg-neutral-900 px-3 py-2.5 text-sm text-white" : "block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>Users</Link>
                      <Link href="/admin/ai-settings" onClick={() => setMobileOpen(false)} className={pathname.startsWith("/admin/ai-settings") ? "block rounded-lg bg-neutral-900 px-3 py-2.5 text-sm text-white" : "block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>AI configuration</Link>
                      <Link href="/admin/audit" onClick={() => setMobileOpen(false)} className={pathname.startsWith("/admin/audit") ? "block rounded-lg bg-neutral-900 px-3 py-2.5 text-sm text-white" : "block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100"}>Audit log</Link>
                    </div>
                  )}
                  <Link href="/help" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100">Help Center</Link>
                  <Link href="/help/contact" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100">Contact Support</Link>

                  <button
                    type="button"
                    onClick={signOut}
                    disabled={signingOut}
                    className="mt-1 block w-full rounded-lg px-3 py-2.5 text-left text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
                  >
                    {signingOut ? "Signing out…" : "Sign out"}
                  </button>
                </div>
              </nav>
            ) : (
              <div className="grid gap-2">
                <Link href="/login?mode=signin" onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-100">Sign in</Link>
                <Link href="/login?mode=signup" onClick={() => setMobileOpen(false)} className="rounded-lg bg-neutral-900 px-3 py-2.5 text-center text-sm font-medium text-white">Start free trial</Link>
              </div>
            )}
          </div>
        )}
      </div>    </header>
  );
}
