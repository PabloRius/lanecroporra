import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

const PAPER = "#f4f0e6";
const INK = "#1c1a17";
const MUTED = "#6b6358";
const BLOOD = "#8b1e1e";

async function fonts() {
  const dir = join(process.cwd(), "src/assets/fonts");
  const [black, italic] = await Promise.all([
    readFile(join(dir, "PlayfairDisplay-Black.ttf")),
    readFile(join(dir, "PlayfairDisplay-MediumItalic.ttf")),
  ]);
  return [
    { name: "Playfair", data: black, weight: 900 as const, style: "normal" as const },
    { name: "Playfair", data: italic, weight: 500 as const, style: "italic" as const },
  ];
}

/** Imagen de vista previa con aspecto de portada de periódico. */
export async function renderOg({
  kicker,
  title,
  subtitle,
  footer = "lanecroporra.com",
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  footer?: string;
}) {
  const long = title.length > 28;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: PAPER,
          color: INK,
          padding: "48px 64px",
          fontFamily: "Playfair",
        }}
      >
        {/* Cabecera */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            paddingBottom: 14,
          }}
        >
          <div style={{ display: "flex", fontSize: 52, fontWeight: 900 }}>
            La Necroporra<span style={{ color: BLOOD, marginLeft: 12 }}>†</span>
          </div>
          <div style={{ display: "flex", fontSize: 22, color: MUTED, letterSpacing: 4, textTransform: "uppercase" }}>
            {kicker}
          </div>
        </div>

        {/* Filete doble */}
        <div style={{ display: "flex", height: 3, background: INK }} />
        <div style={{ display: "flex", height: 3, marginTop: 4, background: INK }} />

        {/* Titular */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          <div
            style={{
              display: "flex",
              fontSize: long ? 76 : 104,
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: -2,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div style={{ display: "flex", marginTop: 24, fontSize: 40, fontStyle: "italic", fontWeight: 500, color: MUTED }}>
              {subtitle}
            </div>
          )}
        </div>

        {/* Pie */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: `2px solid ${INK}`,
            paddingTop: 14,
            fontSize: 24,
            color: MUTED,
          }}
        >
          <span>{footer}</span>
          <span style={{ fontStyle: "italic", fontWeight: 500 }}>Que decida el destino</span>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await fonts() }
  );
}
