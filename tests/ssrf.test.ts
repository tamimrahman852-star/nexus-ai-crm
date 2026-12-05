import { BlockedUrlError, assertPublicUrl, createGuardedLookup, isPrivateAddress, safeFetchHtml } from "@/lib/net/safe-fetch";
import { extractCompanyInfo, guessIndustry } from "@/lib/enrich/extract";

let f = 0;
const check = (n: string, ok: boolean, d = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? "  -> " + d : ""}`); if (!ok) f += 1; };
const blocked = (u: string) => { try { assertPublicUrl(u); return false; } catch (e) { return e instanceof BlockedUrlError; } };

for (const ip of ["127.0.0.1","127.1.2.3","10.0.0.5","172.16.0.1","172.31.255.255","192.168.1.1","169.254.169.254","100.64.0.1","0.0.0.0","224.0.0.1","255.255.255.255","198.18.0.1","::1","::","fc00::1","fd12:3456::1","fe80::1","ff02::1","::ffff:127.0.0.1","::ffff:10.0.0.1","::ffff:7f00:1","64:ff9b::a00:1","2001:db8::1","not-an-ip","999.1.1.1"])
  check(`private/invalid address blocked: ${ip}`, isPrivateAddress(ip));
for (const ip of ["8.8.8.8","1.1.1.1","93.184.216.34","172.32.0.1","172.15.255.255","100.63.0.1","2606:4700:4700::1111","::ffff:8.8.8.8"])
  check(`public address allowed: ${ip}`, !isPrivateAddress(ip));

for (const u of ["http://localhost/","http://localhost:3000/","http://127.0.0.1/","http://[::1]/","http://169.254.169.254/latest/meta-data/","http://metadata.google.internal/","http://10.1.2.3/","http://2130706433/","http://0x7f.1/","http://017700000001/","http://127.1/","http://0/","http://example.com:22/","http://example.com:8080/","http://user:pass@example.com/","ftp://example.com/","file:///etc/passwd","javascript:alert(1)","gopher://example.com/","http://intranet/","http://printer.local/","http://nas.lan/","not a url","http://[::ffff:127.0.0.1]/"])
  check(`URL blocked: ${u}`, blocked(u));
for (const u of ["https://example.com","http://example.com/path?q=1","https://sub.example.co.uk:443/","https://93.184.216.34/"])
  check(`URL allowed: ${u}`, !blocked(u));

async function main() {
// DNS rebinding / hostnames that resolve to internal addresses
const resolve = (addrs: string[]) => (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) => cb(null, addrs.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })));
const guard = (addrs: string[]) => new Promise<string>((res) => createGuardedLookup(resolve(addrs) as never)("evil.example", { all: true } as never, ((e: Error | null, a: unknown) => res(e ? e.name : JSON.stringify(a))) as never));
check("a public-looking name that resolves to 127.0.0.1 is blocked at connect time", (await guard(["127.0.0.1"])) === "BlockedUrlError");
check("a name resolving to the cloud metadata address is blocked", (await guard(["169.254.169.254"])) === "BlockedUrlError");
check("a name with one public and one private address is blocked (no gambling on which is used)", (await guard(["93.184.216.34", "10.0.0.1"])) === "BlockedUrlError");
check("a name resolving only to public addresses is allowed", (await guard(["93.184.216.34"])).includes("93.184.216.34"));
check("an IPv4-mapped IPv6 loopback answer is blocked", (await guard(["::ffff:127.0.0.1"])) === "BlockedUrlError");

// fetching: redirects re-validated, limits enforced (network replaced by a stub)
const html = (body: string, type = "text/html; charset=utf-8", status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers: { "content-type": type, ...headers } });
const seen: string[] = [];
const stub = (routes: Record<string, () => Response>) => async (url: string) => { seen.push(url); const r = routes[url]; if (!r) throw new Error("unexpected request to " + url); return r(); };

const ok = await safeFetchHtml("https://acme.com", { fetchImpl: stub({ "https://acme.com/": () => html("<title>Acme</title>") }) });
check("fetches a normal page", ok.html.includes("Acme") && ok.finalUrl === "https://acme.com/");
const hop = await safeFetchHtml("http://acme.com", { fetchImpl: stub({ "http://acme.com/": () => html("", "text/html", 301, { location: "https://www.acme.com/home" }), "https://www.acme.com/home": () => html("<title>Home</title>") }) });
check("follows a redirect to another public page", hop.finalUrl === "https://www.acme.com/home");
seen.length = 0;
const bad = await safeFetchHtml("https://acme.com", { fetchImpl: stub({ "https://acme.com/": () => html("", "text/html", 302, { location: "http://169.254.169.254/latest/meta-data/" }) }) }).then(() => "allowed", (e) => e.name);
check("a redirect to the metadata address is refused BEFORE it is requested", bad === "BlockedUrlError" && !seen.some((u) => u.includes("169.254")), seen.join(","));
const loopback = await safeFetchHtml("https://acme.com", { fetchImpl: stub({ "https://acme.com/": () => html("", "text/html", 302, { location: "//127.0.0.1:8080/admin" }) }) }).then(() => "allowed", (e) => e.name);
check("a protocol-relative redirect to loopback is refused", loopback === "BlockedUrlError");
const loop = await safeFetchHtml("https://a.com", { fetchImpl: stub({ "https://a.com/": () => html("", "text/html", 302, { location: "https://b.com/" }), "https://b.com/": () => html("", "text/html", 302, { location: "https://a.com/" }) }) }).then(() => "allowed", (e) => e.message);
check("redirect loops stop after 3 hops", /too many times/.test(loop), loop);
const json = await safeFetchHtml("https://acme.com", { fetchImpl: stub({ "https://acme.com/": () => html("{}", "application/json") }) }).then(() => "allowed", (e) => e.message);
check("non-HTML content is refused", /not a web page/.test(json), json);
const big = await safeFetchHtml("https://acme.com", { maxBytes: 1000, fetchImpl: stub({ "https://acme.com/": () => html("a".repeat(50_000)) }) });
check("oversized pages are cut off at the limit", big.truncated && big.html.length === 1000, `len=${big.html.length}`);
const nf = await safeFetchHtml("https://acme.com", { fetchImpl: stub({ "https://acme.com/": () => html("nope", "text/html", 404) }) }).then(() => "allowed", (e) => e.message);
check("error statuses give a plain message", /status 404/.test(nf), nf);
const direct = await safeFetchHtml("http://127.0.0.1:3000/", { fetchImpl: async () => { throw new Error("must not be called"); } }).then(() => "allowed", (e) => e.name);
check("a direct request to loopback never reaches the network layer", direct === "BlockedUrlError");

// extraction
const page = `<!doctype html><html lang="EN-us"><head><title> Acme &amp; Sons | Industrial &lt;b&gt;tools&lt;/b&gt; </title>
<meta name="description" content="We build <script>alert(1)</script> precision tools for factories."><meta property="og:site_name" content="Acme">
</head><body><a href="https://www.linkedin.com/company/acme/">in</a><a href="https://twitter.com/intent/tweet?x=1">share</a><a href="https://x.com/acmehq">x</a>
<a href="https://github.com/acme-org/">gh</a><a href="javascript:alert(1)">bad</a><a href="mailto:Sales@Acme.com?subject=Hi">m</a><a href="mailto:noreply@acme.com">n</a><a href="tel:+1 (415) 555-0100">t</a></body></html>`;
const info = extractCompanyInfo(page);
check("title and description are cleaned of tags, scripts, and entities", info.title === "Acme & Sons | Industrial tools" && !info.description.includes("<") && info.description.includes("precision tools"), JSON.stringify([info.title, info.description]));
check("social profiles found; share links, javascript:, and non-profiles ignored", info.socials.linkedin === "https://www.linkedin.com/company/acme" && info.socials.twitter === "https://x.com/acmehq" && info.socials.github === "https://github.com/acme-org" && Object.keys(info.socials).length === 3, JSON.stringify(info.socials));
check("contact details: real email and phone found, noreply skipped", info.emails.join() === "sales@acme.com" && info.phones.join() === "+1 (415) 555-0100", JSON.stringify([info.emails, info.phones]));
check("language and site name read", info.language === "en-us" && info.siteName === "Acme");
check("an empty page gives empty results, not errors", JSON.stringify(extractCompanyInfo("")) === JSON.stringify({ title: "", description: "", siteName: "", language: "", socials: {}, emails: [], phones: [] }));
check("industry guess from the page's own words", guessIndustry("Cloud software platform for developers") === "Software" && guessIndustry("Freight and warehouse logistics") === "Logistics" && guessIndustry("Lorem ipsum") === "");
console.log(f === 0 ? "\nALL CHECKS PASSED" : `\n${f} FAILED`); process.exit(f === 0 ? 0 : 1);
}
main();
