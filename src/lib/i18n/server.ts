import "server-only";

import { cookies } from "next/headers";

import { LOCALE_COOKIE, isLocale, translate, type Locale, type Translate } from "@/lib/i18n/messages";

/** The language chosen with the language switch, read from its cookie. */
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : "en";
}

/** A translate function for server components. */
export async function getT(): Promise<{ t: Translate; locale: Locale }> {
  const locale = await getLocale();
  return { locale, t: (key, vars) => translate(locale, key, vars) };
}
