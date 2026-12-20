"use client";

import { useEffect } from "react";

/** Registers the service worker in production only, so it never gets in the way of development. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
      console.warn("The service worker could not be registered:", error);
    });
  }, []);
  return null;
}
