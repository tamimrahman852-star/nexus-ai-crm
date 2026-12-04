import type { ReactNode } from "react";
import Link from "next/link";

// [[lead:ID|Company]] becomes a link to that lead, and **text** becomes bold. Everything else stays plain text,
// and React escapes it, so a model (or a lead note it quoted) can never inject markup or scripts.
const TOKEN = /\[\[lead:([A-Za-z0-9_-]{1,100})\|([^\]]{1,120})\]\]|\*\*([^*]{1,200})\*\*/g;

function inline(line: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let index = 0;
  for (const match of line.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) out.push(line.slice(last, start));
    if (match[1]) {
      out.push(
        <Link key={`${keyPrefix}-${index}`} href={`/dashboard/pipeline?lead=${encodeURIComponent(match[1])}`} className="font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400">
          {match[2]}
        </Link>,
      );
    } else {
      out.push(<strong key={`${keyPrefix}-${index}`}>{match[3]}</strong>);
    }
    last = start + match[0].length;
    index += 1;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];

  const flush = (key: number) => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={`ul-${key}`} className="my-1 list-disc space-y-1 pl-5">
        {bullets.map((item, i) => (
          <li key={i}>{inline(item, `b${key}-${i}`)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  text.split("\n").forEach((raw, i) => {
    const bullet = raw.match(/^\s*(?:[-*•])\s+(.*)$/);
    if (bullet) {
      bullets.push(bullet[1]);
      return;
    }
    flush(i);
    if (raw.trim()) blocks.push(<p key={`p-${i}`}>{inline(raw, `p${i}`)}</p>);
  });
  flush(text.split("\n").length);

  return <div className="space-y-1.5 text-sm leading-relaxed">{blocks}</div>;
}
