import "server-only";

import dns from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * Fetching an address that a user typed is a classic way to attack a server (SSRF): point it at
 * http://169.254.169.254/ or http://localhost:5432/ and read internal data. This module refuses
 * every address that is not a plain public website, checks again after each redirect, and checks
 * the real IP address at connection time so DNS tricks cannot slip past it.
 */

export class BlockedUrlError extends Error {
  constructor(message = "That address is not allowed.") {
    super(message);
    this.name = "BlockedUrlError";
  }
}

function ipv4ToInts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const ints = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  return ints.every((value) => value >= 0 && value <= 255) ? ints : null;
}

function expandIpv6(address: string): number[] | null {
  let value = address.toLowerCase().split("%")[0];
  // An embedded IPv4 tail such as ::ffff:127.0.0.1
  const tail = value.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const v4 = ipv4ToInts(tail[1]);
    if (!v4) return null;
    value = value.slice(0, -tail[1].length) + ((v4[0] << 8) | v4[1]).toString(16) + ":" + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if ((halves.length === 1 && head.length !== 8) || missing < 0) return null;
  const groups = [...head, ...(halves.length === 2 ? new Array<string>(missing).fill("0") : []), ...rest];
  const ints = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN));
  return ints.length === 8 && ints.every((v) => Number.isFinite(v)) ? ints : null;
}

/** True for any address that is not on the public internet. Unparseable input counts as private. */
export function isPrivateAddress(address: string): boolean {
  const v4 = ipv4ToInts(address);
  if (v4) {
    const [a, b, c] = v4;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = expandIpv6(address);
  if (!v6) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = v6;
  if (v6.every((group) => group === 0)) return true; // ::
  if (v6.slice(0, 7).every((group) => group === 0) && g7 === 1) return true; // ::1
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((g0 & 0xff00) === 0xff00) return true; // multicast
  // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::/96): judge the embedded IPv4 address.
  const embedded = (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) || (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0);
  if (embedded) return isPrivateAddress(`${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`);
  return g0 === 0x2001 && g1 === 0x0db8; // documentation range
}

const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".localdomain", ".lan", ".home", ".corp"];

/** Throws unless the address is an ordinary public http(s) website. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError("That does not look like a valid web address.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedUrlError();
  if (url.username || url.password) throw new BlockedUrlError();
  if (url.port && url.port !== "80" && url.port !== "443") throw new BlockedUrlError();

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || !host.includes(".") && isIP(host) === 0 && !host.includes(":")) throw new BlockedUrlError();
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) throw new BlockedUrlError();
  if ((isIP(host) !== 0 || host.includes(":")) && isPrivateAddress(host)) throw new BlockedUrlError();
  return url;
}

type Resolver = (hostname: string, options: dns.LookupAllOptions, callback: (error: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void) => void;

/**
 * A DNS lookup that refuses to hand back a private address. The HTTP client uses it to connect, so the
 * address that was checked is the address that is used (there is no gap for DNS rebinding).
 */
export function createGuardedLookup(resolver: Resolver = (hostname, options, callback) => dns.lookup(hostname, options, callback)) {
  return (hostname: string, options: dns.LookupOptions, callback: (error: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void) => {
    resolver(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
        return callback(new BlockedUrlError() as unknown as NodeJS.ErrnoException, "", 0);
      }
      if (options.all) return callback(null, addresses);
      return callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

export const guardedAgent = new Agent({ connect: { lookup: createGuardedLookup() as never } });

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  /** For tests only: replaces the network call. URLs are still validated before it is used. */
  fetchImpl?: (url: string, init: { redirect: "manual"; signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;
}

export interface SafeFetchResult {
  finalUrl: string;
  html: string;
  truncated: boolean;
}

/** Downloads one HTML page from a public website, with strict limits. */
export async function safeFetchHtml(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { maxBytes = 500_000, timeoutMs = 8000, maxRedirects = 3 } = options;
  const doFetch =
    options.fetchImpl ??
    (((url, init) => undiciFetch(url, { ...init, dispatcher: guardedAgent }) as unknown as Promise<Response>) as NonNullable<SafeFetchOptions["fetchImpl"]>);

  let url = assertPublicUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await doFetch(url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": "NexusAI-CRM-Enrichment/1.0", Accept: "text/html,application/xhtml+xml" },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) throw new Error("The website redirected without saying where.");
      // Every hop is checked again, so a public site cannot bounce the request to an internal address.
      url = assertPublicUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`The website answered with status ${response.status}.`);
    }
    const type = response.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml\+xml/i.test(type)) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("That address is not a web page.");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("The website sent no content.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    let truncated = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        chunks.push(value.slice(0, value.length - (size - maxBytes)));
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
    }
    return { finalUrl: url.toString(), html: Buffer.concat(chunks).toString("utf-8"), truncated };
  }
  throw new Error("The website redirected too many times.");
}
