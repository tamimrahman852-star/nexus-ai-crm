import { signClick } from "@/lib/email/signing";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Only http and https addresses are ever turned into links.
const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

export interface TrackingOptions {
  token: string;
  /** Public https address of this app, with no trailing slash. */
  baseUrl: string;
  secret: string;
}

/**
 * Turns a plain-text message into a safe HTML email.
 * Everything the sender typed is escaped. With tracking, links go through a signed redirect and a 1x1 image records opens.
 */
export function buildEmailContent(body: string, tracking: TrackingOptions | null): { text: string; html: string } {
  const renderLine = (line: string): string => {
    let out = "";
    let last = 0;
    for (const match of line.matchAll(URL_PATTERN)) {
      const start = match.index ?? 0;
      let url = match[0];
      const trailing = url.match(TRAILING_PUNCTUATION)?.[0] ?? "";
      if (trailing) url = url.slice(0, -trailing.length);

      out += escapeHtml(line.slice(last, start));
      const href = tracking
        ? `${tracking.baseUrl}/api/t/c/${tracking.token}?u=${encodeURIComponent(url)}&s=${signClick(tracking.secret, tracking.token, url)}`
        : url;
      out += `<a href="${escapeHtml(href)}">${escapeHtml(url)}</a>${escapeHtml(trailing)}`;
      last = start + match[0].length;
    }
    return out + escapeHtml(line.slice(last));
  };

  const paragraphs = body
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => `<p style="margin:0 0 14px">${paragraph.split("\n").map(renderLine).join("<br>")}</p>`)
    .join("");

  const pixel = tracking
    ? `<img src="${escapeHtml(`${tracking.baseUrl}/api/t/o/${tracking.token}.gif`)}" width="1" height="1" alt="" style="display:none">`
    : "";

  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:1.55;color:#111827">${paragraphs}${pixel}</div>`;
  return { text: body.replace(/\r\n/g, "\n").trim(), html };
}
