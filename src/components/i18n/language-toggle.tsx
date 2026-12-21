"use client";

import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";

import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { LOCALE_COOKIE } from "@/lib/i18n/messages";

/** Switches between English and Bangla. The choice is remembered in a cookie so the server can render the right language. */
export function LanguageToggle({ className }: { className?: string }) {
  const router = useRouter();
  const { locale } = useI18n();
  const next = locale === "en" ? "bn" : "en";

  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      lang={next}
      onClick={() => {
        document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
        router.refresh();
      }}
      aria-label={next === "bn" ? "বাংলায় দেখুন (Switch to Bangla)" : "Switch to English"}
    >
      <Languages className="size-4" aria-hidden />
      {next === "bn" ? "বাংলা" : "English"}
    </Button>
  );
}
