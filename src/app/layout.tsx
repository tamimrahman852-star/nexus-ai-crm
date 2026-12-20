import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

const sans = Instrument_Sans({
  subsets: ["latin"],
  display: "swap",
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${sans.className} min-h-dvh bg-background text-foreground antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <RegisterServiceWorker />
          <Toaster position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
