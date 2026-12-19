export function KpiRow({ tiles, follow, t }) {
  return (
    <div className="stats homeStats">
      {tiles.map((tile) => (
        <button
          key={tile.key}
          title={t(tile.reason || tile.labelKey)}
          onClick={() =>
            tile.link ? follow(tile.link) : alert(t(tile.reason))
          }
        >
          {t(tile.labelKey)}
          <strong>{tile.value ?? "—"}</strong>
          {tile.reason && <span className="muted">{t(tile.reason)}</span>}
        </button>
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
