import { cash } from "../../../../shared/rupees";
// One bar for each project beside a label, in crore rupees.
export function HeadChart({
  chart,
  projects,
  t,
  money = null,
  empty = "",
}) {
  if (!chart) return null;
  const names = chart.projects.map(
      (code) => projects.find((p) => p.code === code)?.name ?? code,
    ),
    max = Math.max(1, ...chart.data.flatMap((row) => row.slice(1)));
  return (
    <div className="panel padBox setupChart">
      <h2>{t(chart.titleKey)}</h2>
      {names.length > 1 && (
        <span className="chartKey">
          {names.map((name, i) => (
            <span key={name} className={"series" + (i % 2)}>
              {name}
            </span>
          ))}
        </span>
      )}
      {empty && max === 1 && <p className="muted">{t(empty)}</p>}
      {!(empty && max === 1) &&
        chart.data.map(([label, ...values]) => (
          <div className="metric" key={label}>
            {t(label)}
            <div>
              {values.map(
                (v, i) =>
                  v != null && (
                    <div key={names[i]} className={"series" + (i % 2)}>
                      <span style={{ width: (55 * v) / max + "%" }} />
                      <span className="finBar" title={cash(v)}>
                        {money ? money(v) : `₹${(v / 1e9).toFixed(2)} Cr`}
                      </span>
                    </div>
                  ),
              )}
            </div>
          </div>
        ))}
      {chart.notes?.map((n) => (
        <small className="muted" key={n.reference}>
          {n.project} · {n.reference} · {t(n.text)}
        </small>
      ))}
    </div>
  );
}
