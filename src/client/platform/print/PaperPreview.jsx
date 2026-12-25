import "@fontsource/noto-sans-telugu/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import { useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import "./paper.css";
const mm = 25.4 / 72,
  order = { line: 1, image: 2, qr: 2, text: 3 },
  place = (o) => (o.t === "rect" ? (o.fill ? -1 : 0) : order[o.t]);
function Op({ o, pictures }) {
  const logo = o.t === "image" && pictures[o.name];
  if (o.t === "rect")
    return (
      <rect
        x={o.x}
        y={o.y}
        width={o.w}
        height={o.h}
        fill={o.fill || "none"}
        stroke={o.line || "none"}
        strokeWidth={o.lw}
      />
    );
  if (o.t === "line")
    return (
      <line
        x1={o.x1}
        y1={o.y1}
        x2={o.x2}
        y2={o.y2}
        stroke={o.color}
        strokeWidth={o.lw}
      />
    );
  if (o.t === "text")
    return (
      <text
        x={o.x}
        y={o.y}
        fontSize={o.pt * mm}
        fontWeight={o.bold ? 700 : 400}
        fill={o.color}
        // The width of the PDF, whatever font the screen has.
        textLength={o.w > 0 ? o.w : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {o.s}
      </text>
    );
  if (o.t === "image")
    return logo ? (
      <image
        x={o.x}
        y={o.y}
        width={o.w}
        height={o.h}
        preserveAspectRatio="xMinYMax meet"
        href={
          "data:image/" +
          (logo.startsWith("iVBOR") ? "png" : "jpeg") +
          ";base64," +
          logo
        }
      />
    ) : null;
  // The code itself is in the file. The preview shows its place.
  return (
    <rect
      x={o.x}
      y={o.y}
      width={o.size}
      height={o.size}
      fill="none"
      stroke="#1E2A3A"
      strokeWidth="0.3"
      strokeDasharray="1"
    />
  );
}
// The pages as the PDF will have them, drawn from the same places.
export function PaperPreview({ paper, t }) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="paperPreview">
      <div className="paperTools">
        <span>
          {paper.pages.length} {t(paper.pages.length === 1 ? "page" : "pages")}
        </span>
        <button
          type="button"
          aria-label={t("Zoom out")}
          disabled={zoom === 1}
          onClick={() => setZoom((z) => z - 0.5)}
        >
          <ZoomOut size={16} />
        </button>
        <button
          type="button"
          aria-label={t("Zoom in")}
          disabled={zoom === 3}
          onClick={() => setZoom((z) => z + 0.5)}
        >
          <ZoomIn size={16} />
        </button>
      </div>
      <div
        className="paperPages"
        role="region"
        tabIndex={0}
        aria-label={t("Preview")}
      >
        {paper.pages.map((p, i) => (
          <svg
            key={i}
            viewBox={`0 0 ${p.w} ${p.h}`}
            style={{ width: zoom * 100 + "%" }}
            role="img"
            aria-label={t("Page") + " " + (i + 1)}
          >
            {[...p.ops]
              .sort((a, b) => place(a) - place(b))
              .map((o, n) => (
                <Op
                  key={n}
                  o={o}
                  pictures={{ ...paper.images, logo: paper.logo }}
                />
              ))}
            {(p.marks ?? []).map((m) => (
              <text
                key={m.s}
                x={p.w / 2}
                y={p.h / 2}
                fontSize={(m.pt ?? 70) * mm}
                fontWeight="700"
                fill={m.color ?? "#5B6B7E"}
                opacity={m.opacity ?? 0.13}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${-(m.angle ?? 45)} ${p.w / 2} ${p.h / 2})`}
              >
                {m.s}
              </text>
            ))}
          </svg>
        ))}
      </div>
    </div>
  );
}
