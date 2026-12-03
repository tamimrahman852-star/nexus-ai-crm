import { createHmac, timingSafeEqual } from "node:crypto";

interface VerifyInput {
  /** The signing secret from Resend, which starts with "whsec_". */
  secret: string;
  id: string | null;
  timestamp: string | null;
  /** The svix-signature header, for example "v1,abc= v1,def=". */
  signature: string | null;
  /** The raw, unparsed request body. */
  payload: string;
  now?: number;
  toleranceSeconds?: number;
}

/** Verifies a webhook signed with the Svix scheme that Resend uses. */
export function verifySvixSignature({ secret, id, timestamp, signature, payload, now = Date.now(), toleranceSeconds = 300 }: VerifyInput): boolean {
  if (!id || !timestamp || !signature) return false;

  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(now / 1000 - sentAt) > toleranceSeconds) return false;

  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${payload}`).digest();

  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
