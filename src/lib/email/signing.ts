import { createHmac, timingSafeEqual } from "node:crypto";

/** Signs a tracked link so the click route can only redirect to addresses that were really in an email. */
export function signClick(secret: string, token: string, url: string): string {
  return createHmac("sha256", secret).update(`${token}|${url}`).digest("base64url");
}

export function verifyClick(secret: string, token: string, url: string, signature: string): boolean {
  const expected = Buffer.from(signClick(secret, token, url));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
