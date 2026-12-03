import "server-only";

import { createHash } from "node:crypto";

import { isAdminConfigured } from "@/lib/supabase/admin";

export interface EmailConfig {
  apiKey: string | null;
  /** The bare address emails are sent from, such as hello@yourdomain.com. */
  fromAddress: string | null;
  apiUrl: string;
  siteUrl: string | null;
  /** Open and click tracking only works when recipients can reach the site, so it needs a public https URL. */
  trackingEnabled: boolean;
  trackingSecret: string | null;
  dailyLimit: number;
}

function addressOf(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim();
}

function isPublicHttps(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    return (
      parsed.protocol === "https:" &&
      host !== "localhost" &&
      !host.endsWith(".local") &&
      !/^(127\.|10\.|192\.168\.|0\.)/.test(host)
    );
  } catch {
    return false;
  }
}

export function getEmailConfig(): EmailConfig {
  const rawFrom = process.env.EMAIL_FROM?.trim() ?? "";
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "") || null;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const explicitSecret = process.env.EMAIL_TRACKING_SECRET?.trim();
  const trackingSecret = explicitSecret || (serviceKey ? createHash("sha256").update(`nexus-tracking:${serviceKey}`).digest("hex") : null);

  const dailyLimit = Number.parseInt(process.env.EMAIL_DAILY_LIMIT ?? "", 10);

  return {
    apiKey: process.env.RESEND_API_KEY?.trim() || null,
    fromAddress: rawFrom ? addressOf(rawFrom) : null,
    apiUrl: (process.env.RESEND_API_URL?.trim() || "https://api.resend.com").replace(/\/+$/, ""),
    siteUrl,
    trackingEnabled: Boolean(siteUrl && isPublicHttps(siteUrl) && trackingSecret && isAdminConfigured()),
    trackingSecret,
    dailyLimit: Number.isFinite(dailyLimit) && dailyLimit > 0 ? dailyLimit : 200,
  };
}

export function isEmailConfigured(config: EmailConfig = getEmailConfig()): boolean {
  return Boolean(config.apiKey && config.fromAddress);
}
