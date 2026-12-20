import { ImageResponse } from "next/og";

const SIZES: Record<string, { px: number; maskable: boolean }> = {
  "192": { px: 192, maskable: false },
  "512": { px: 512, maskable: false },
  // Maskable icons keep the mark inside a central safe zone, because the OS may crop the edges into a circle or squircle.
  "maskable-512": { px: 512, maskable: true },
};

export async function GET(_request: Request, context: { params: Promise<{ size: string }> }) {
  const { size } = await context.params;
  const spec = SIZES[size];
  if (!spec) return new Response("Not found", { status: 404 });

  const mark = Math.round(spec.px * (spec.maskable ? 0.46 : 0.62));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#4f46e5", borderRadius: spec.maskable ? 0 : Math.round(spec.px * 0.22) }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: mark, fontWeight: 800, color: "#ffffff", letterSpacing: -mark / 12 }}>N</div>
      </div>
    ),
    { width: spec.px, height: spec.px, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
