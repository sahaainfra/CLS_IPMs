import { createContext, useContext, useEffect, useState } from "react";
import { cash } from "../../../shared/rupees";
import { usePhone } from "./PageHeader";

const Figures = createContext(null);
export function FigureProvider({ children }) {
  const [notice, set] = useState(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => set(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <Figures.Provider value={set}>
      {children}
      {notice && (
        <div role="status" className="fullFigure">
          {notice.value}
        </div>
      )}
    </Figures.Provider>
  );
}
export function shortMoney(paise) {
  const n = Math.abs(paise);
  const scale = n >= 1e9 ? 1e9 : n >= 1e7 ? 1e7 : 1;
  return scale === 1
    ? cash(paise)
    : "₹" + (paise / scale).toFixed(2) + (scale === 1e9 ? " Cr" : " L");
}
export function FigureTile({
  label,
  shortLabel = null,
  value,
  paise = null,
  tone = "",
  icon = null,
  children = null,
  ...button
}) {
  const show = useContext(Figures);
  const phone = usePhone();
  const compactLabel = phone && shortLabel;
  const full = paise == null ? null : cash(paise);
  return (
    <button
      {...button}
      title={compactLabel ? label : button.title}
      aria-label={
        full || compactLabel
          ? label + " " + (full ?? value)
          : button["aria-label"]
      }
      onClick={(e) => {
        if (phone && full) show({ value: label + " · " + full });
        button.onClick?.(e);
      }}
    >
      <span>
        {icon}
        {compactLabel || label}
      </span>
      <strong className={tone} data-full={full}>
        {full ? (phone ? shortMoney(paise) : full) : value}
      </strong>
      {children}
    </button>
  );
}
export function KpiRow({ tiles, follow, t }) {
  return (
    <div className="stats homeStats">
      {tiles.map((tile) => (
        <FigureTile
          label={t(tile.labelKey)}
          value={tile.value ?? "—"}
          paise={
            tile.amountPaise ??
            (tile.unit === "paise" ? (tile.value ?? undefined) : undefined)
          }
          key={tile.key}
          title={t(tile.reason || tile.labelKey)}
          onClick={() =>
            tile.link ? follow(tile.link) : alert(t(tile.reason))
          }
        >
          {tile.reason && <span className="muted">{t(tile.reason)}</span>}
        </FigureTile>
      ))}
    </div>
  );
}
export function Chart({ chart, t }) {
  const max = Math.max(
    1,
    ...chart.series.flatMap((s) => s.points.map((p) => p.value)),
  );
  return (
    <>
      <h2>{t(chart.titleKey)}</h2>
      {chart.series.map((s) => (
        <div key={s.key}>
          {s.key}
          {s.points.map((p) => (
            <div className="bar" key={p.key}>
              {t(p.key)}
              <span style={{ width: (p.value / max) * 45 + "%" }} />
              {p.value}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
