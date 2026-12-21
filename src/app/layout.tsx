import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/components/i18n/i18n-provider";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { getLocale } from "@/lib/i18n/server";

const sans = Instrument_Sans({
  subsets: ["latin"],
  display: "swap",
});

// Bangla needs its own font: the main interface font has no Bengali letters.
const bengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  display: "swap",
  variable: "--font-bn",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "NexusAI CRM: see which deals are ready to close",
    template: "%s · NexusAI CRM",
  },
  description:
    "NexusAI CRM scores every lead, explains why it matters, and drafts the follow-up. Explore the live demo with no sign-up.",
  appleWebApp: { capable: true, title: "NexusAI", statusBarStyle: "default" },
  openGraph: {
    title: "NexusAI CRM",
    description: "AI-powered lead scoring, pipeline, and outreach automation.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0e13" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={`${sans.className} ${bengali.variable} min-h-dvh bg-background text-foreground antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <I18nProvider locale={locale}>
            {children}
            <RegisterServiceWorker />
            <Toaster position="bottom-right" />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
