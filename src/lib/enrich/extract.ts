/**
 * Pulls a few public facts out of a company homepage. It reads only the title, meta tags, and
 * contact or social links, never the page body, and it returns plain strings that are safe to display.
 */

export interface CompanyInfo {
  title: string;
  description: string;
  siteName: string;
  language: string;
  socials: Partial<Record<"linkedin" | "twitter" | "facebook" | "instagram" | "github" | "youtube", string>>;
  emails: string[];
  phones: string[];
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

function clean(value: string | undefined, max: number): string {
  if (!value) return "";
  return value
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/&#(\d+);/g, (_, code: string) => (Number(code) < 0x10ffff ? String.fromCodePoint(Number(code)) : ""))
    // Decode first, then strip: markup hidden behind entities must not survive either.
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return result;
}

const SOCIAL_HOSTS: [keyof CompanyInfo["socials"], RegExp][] = [
  ["linkedin", /^(?:[a-z]+\.)?linkedin\.com$/],
  ["twitter", /^(?:www\.)?(?:twitter|x)\.com$/],
  ["facebook", /^(?:www\.|m\.)?facebook\.com$/],
  ["instagram", /^(?:www\.)?instagram\.com$/],
  ["github", /^(?:www\.)?github\.com$/],
  ["youtube", /^(?:www\.)?youtube\.com$/],
];
const SHARE_PATHS = /\/(share|sharer|intent|dialog|plugins|hashtag|search)(\/|\.php|$)/i;
const EMAIL = /^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/i;

export function extractCompanyInfo(html: string): CompanyInfo {
  const head = html.slice(0, 400_000);
  const meta: Record<string, string> = {};
  for (const match of head.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = attributes(match[0]);
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = attrs.content;
  }

  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const language = head.match(/<html\b[^>]*\blang\s*=\s*["']?([a-zA-Z-]{2,10})/i)?.[1] ?? "";

  const socials: CompanyInfo["socials"] = {};
  const emails: string[] = [];
  const phones: string[] = [];

  for (const match of head.matchAll(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const href = attributes(match[0]).href?.trim();
    if (!href) continue;

    if (/^mailto:/i.test(href)) {
      const address = decodeURIComponent(href.slice(7).split("?")[0]).trim().toLowerCase();
      if (EMAIL.test(address) && !/(noreply|no-reply|example\.|sentry|wixpress)/.test(address) && !emails.includes(address) && emails.length < 3) emails.push(address);
      continue;
    }
    if (/^tel:/i.test(href)) {
      const number = clean(decodeURIComponent(href.slice(4)), 30);
      if (/^[+\d][\d\s().-]{5,}$/.test(number) && !phones.includes(number) && phones.length < 2) phones.push(number);
      continue;
    }
    try {
      const url = new URL(href);
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      const found = SOCIAL_HOSTS.find(([, host]) => host.test(url.hostname.toLowerCase()));
      if (found && !socials[found[0]] && url.pathname.length > 1 && !SHARE_PATHS.test(url.pathname)) {
        socials[found[0]] = `https://${url.hostname.toLowerCase()}${url.pathname.replace(/\/+$/, "")}`.slice(0, 200);
      }
    } catch {
      // Relative or malformed links are not social profiles.
    }
  }

  return {
    title: clean(meta["og:title"] || titleTag, 160),
    description: clean(meta["og:description"] || meta["description"] || meta["twitter:description"], 400),
    siteName: clean(meta["og:site_name"] || meta["application-name"], 100),
    language: language.toLowerCase(),
    socials,
    emails,
    phones,
  };
}

const INDUSTRY_KEYWORDS: [string, RegExp][] = [
  ["Software", /\b(software|saas|platform|app|api|cloud|developer|devops|ai\b|machine learning)\b/i],
  ["Financial Services", /\b(bank|banking|fintech|payments?|lending|insurance|invest\w*|wealth|capital)\b/i],
  ["Healthcare", /\b(health\w*|clinic|hospital|medical|pharma\w*|biotech|patients?|wellness)\b/i],
  ["Logistics", /\b(logistics|shipping|freight|supply chain|delivery|warehouse|fleet)\b/i],
  ["Retail & E-commerce", /\b(shop|store|retail|e-?commerce|fashion|marketplace|merchandise)\b/i],
  ["Education", /\b(school|university|learning|courses?|education|training|students?|edtech)\b/i],
  ["Manufacturing", /\b(manufactur\w*|factory|industrial|machinery|engineering|production)\b/i],
  ["Real Estate", /\b(real estate|property|properties|realty|housing|construction)\b/i],
  ["Marketing & Media", /\b(marketing|advertis\w*|agency|media|branding|creative|content)\b/i],
  ["Energy", /\b(energy|solar|renewable|oil|gas|utilities|power)\b/i],
  ["Hospitality & Travel", /\b(hotel|travel|tourism|restaurant|hospitality|booking)\b/i],
];

/** A cheap, offline guess at the industry from the page's own words. The AI summary replaces it when a model is configured. */
export function guessIndustry(text: string): string {
  return INDUSTRY_KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? "";
}
