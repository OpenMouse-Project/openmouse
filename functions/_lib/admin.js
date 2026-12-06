// Shared admin-token check used by the site guard (functions/_middleware.js)
// and the admin endpoints under functions/api/admin/*.
//
// The token is a shared secret in env.ADMIN_TOKEN. Every helper here fails
// closed: an unset secret means "not admin", never "trusted".

export const ADMIN_UNBAN_PATH = "/api/admin/unban";

// Constant-time string compare — a plain `===` leaks the token prefix one byte
// at a time to a patient attacker.
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function tokenFrom(request) {
  const header = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (match) return match[1].trim();
  return request.headers.get("x-admin-token") ?? "";
}

export function isAdminRequest(request, env) {
  const expected = env.ADMIN_TOKEN;
  if (!expected) return false;
  return safeEqual(tokenFrom(request), expected);
}

/** The narrow case the guard exempts from a permanent IP ban: a correctly
    authenticated call to the unban endpoint itself. Nothing else qualifies, so
    a leaked token can't browse the site from a banned IP. */
export function isAdminUnbanRequest(request, env, pathname) {
  return pathname === ADMIN_UNBAN_PATH && isAdminRequest(request, env);
}
