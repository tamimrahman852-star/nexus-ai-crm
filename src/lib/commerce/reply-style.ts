/** Extra instruction lines for reply prompts, from the shop's own settings. */
export function replyStyle(language?: string | null, templates?: string | null): string {
  const lines = [language === "bn" ? "Write the reply in Bengali." : language === "en" ? "Write the reply in English." : "Write the reply in the same language as the message."];
  if (templates?.trim()) lines.push(`Where one of the shop's ready replies fits, follow its wording. Ready replies: ${JSON.stringify(templates.trim().slice(0, 4000))}`);
  return lines.join("\n");
}
