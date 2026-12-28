import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { ChartColumn as SectionChartColumn } from "lucide-react";
import { value } from "./homeConfig";
const cr = (n) => value("cost", n);
export function Charts({ data, t }) {
  const { chart, cash } = data;
  const max = Math.max(1, ...cash.flatMap((r) => [r.cost, r.sale, r.net])),
    min = Math.min(0, ...cash.map((r) => r.net));
  const y = (n) => 116 - (110 * (n - min)) / (max - min);
  return (
    <div className="columns budCharts">
      <section className="panel padBox">
        <h2>{t(chart.titleKey)}</h2>
        <p>
          {t("Sale value before GST")} · {cr(chart.sale)}
        </p>
        {chart.data.map(([label], i) => (
          <div className="budResource" key={label}>
            <span>{t(label)}</span>
            <div>
              <span
                style={{
                  width:
                    Math.min(100, (100 * chart.totals[i]) / (chart.sale || 1)) +
                    "%",
                }}
              />
            </div>
            <b>{cr(chart.totals[i])}</b>
          </div>
        ))}
      </section>
      <section className="panel padBox">
        <h2>{t("Cash in and out")}</h2>
        {cash.length ? (
          <>
            <p className="budLegend">
              <span>{t("Planned cost")}</span> · <span>{t("Cash in")}</span> ·{" "}
              <span>{t("Cumulative net")}</span>
            </p>
            <svg
              viewBox={"0 0 " + cash.length * 32 + " 142"}
              role="img"
              aria-label={t("Cash in and out")}
            >
              <line
                x1={0}
                x2={cash.length * 32}
                y1={y(0)}
                y2={y(0)}
                stroke="var(--muted)"
              />
              {cash.map((r, i) => (
                <g key={r.quarter} transform={"translate(" + i * 32 + " 0)"}>
                  <title>
                    {[r.quarter, cr(r.cost), cr(r.sale), cr(r.net)].join(" · ")}
                  </title>
                  <rect
                    x="6"
                    width="9"
                    y={y(r.cost)}
                    height={y(0) - y(r.cost)}
                    fill="var(--text-link)"
                  />
                  <rect
                    x="16"
                    width="9"
                    y={y(r.sale)}
                    height={y(0) - y(r.sale)}
                    fill="var(--good)"
                  />
                  <text x="16" y="127" fontSize="9" textAnchor="middle">
                    {r.quarter.slice(-2)}
                  </text>
                  {(!i || r.quarter.endsWith("Q1")) && (
                    <text x="16" y="138" textAnchor="middle" fontSize="9">
                      {r.quarter.slice(0, 4)}
                    </text>
                  )}
                </g>
              ))}
              <polyline
                fill="none"
                stroke="var(--caution)"
                strokeWidth={2}
                points={cash
                  .map((r, i) => 16 + 32 * i + "," + y(r.net))
                  .join(" ")}
              />
            </svg>
            <DeskSection title={t("Quarterly figures")} icon={SectionChartColumn} initial={false}>
              {cash.map((r) => (
                <p key={r.quarter}>
                  {r.quarter} · {cr(r.cost)} / {cr(r.sale)} / {cr(r.net)}
                </p>
              ))}
            </DeskSection>
          </>
        ) : (
          "—"
        )}
      </section>
    </div>
  );
}
