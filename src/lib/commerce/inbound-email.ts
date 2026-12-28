/** Automated mail is never taken in: answering it could loop for ever. */
export function isAutomated(from: string, headers: Record<string, string>) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  return /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)[@+.-]/i.test(from)
    || (h["auto-submitted"] !== undefined && h["auto-submitted"] !== "no")
    || /bulk|junk|list/.test(h["precedence"] ?? "")
    || h["list-unsubscribe"] !== undefined;
}

/** Subject and readable text, cut to what the inbox and the AI need. */
export function emailText(subject: string | null, text: string | null, html: string | null) {
  const body = text?.trim() || (html ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return `${subject?.trim() || "(no subject)"}\n\n${body}`.slice(0, 3000);
}
