const ALLOWED = [/^\/join\/[\w-]+$/, /^\/app\/connect\?challenge=[\w-]+$/];

/** Where to go after signing in. Only pages that need it are allowed, so a link can't send people elsewhere. */
export function safeNextPath(next: string | string[] | undefined): string {
  return typeof next === "string" && ALLOWED.some((pattern) => pattern.test(next)) ? next : "/";
}
