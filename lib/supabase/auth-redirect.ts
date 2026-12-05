export function safeNextPath(value: string | null, applicationOrigin: string): string {
  if (!value?.startsWith("/") || value.includes("\\") || [...value].some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127) || /%(?![a-f0-9]{2})/iu.test(value)) return "/";
  const pathname = value.split(/[?#]/u, 1)[0];
  if (pathname.startsWith("//") || /%(?:2f|5c|25|0[0-9a-f]|1[0-9a-f]|7f)/iu.test(pathname)) return "/";

  const destination = new URL(value, applicationOrigin);
  if (destination.origin !== applicationOrigin || destination.pathname.startsWith("//")) return "/";
  return destination.pathname + destination.search + destination.hash;
}

export function isEmailOtpType(value: string | null): value is "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "email" {
  return value === "signup" || value === "invite" || value === "magiclink" ||
    value === "recovery" || value === "email_change" || value === "email";
}
