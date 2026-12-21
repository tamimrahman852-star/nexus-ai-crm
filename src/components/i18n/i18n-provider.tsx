"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

import { translate, type Locale, type MessageKey, type Translate } from "@/lib/i18n/messages";

interface I18nValue {
  locale: Locale;
  t: Translate;
  /** The display name of a lead stage or priority in the current language. */
  stage: (stage: string) => string;
  priority: (priority: string) => string;
}

const I18nContext = createContext<I18nValue>({
  locale: "en",
  t: (key, vars) => translate("en", key, vars),
  stage: (value) => value,
  priority: (value) => value,
});

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = useCallback<Translate>((key, vars) => translate(locale, key, vars), [locale]);
  const value = useMemo<I18nValue>(
    () => ({
      locale,
      t,
      stage: (stage) => t(`stage.${stage}` as MessageKey),
      priority: (priority) => t(`priority.${priority}` as MessageKey),
    }),
    [locale, t],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
