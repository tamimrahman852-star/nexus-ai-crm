import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "NexusAI CRM",
    short_name: "NexusAI",
    description: "AI-powered CRM: score leads, manage the pipeline, and follow up.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0c0e13",
    theme_color: "#4f46e5",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Pipeline", url: "/dashboard/pipeline", icons: [{ src: "/pwa-icon/192", sizes: "192x192" }] },
      { name: "Assistant", url: "/dashboard/assistant", icons: [{ src: "/pwa-icon/192", sizes: "192x192" }] },
      { name: "Tasks", url: "/dashboard/tasks", icons: [{ src: "/pwa-icon/192", sizes: "192x192" }] },
    ],
  };
}
