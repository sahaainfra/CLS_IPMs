import { cash } from "../../../shared/rupees";
import { fullDate } from "./words";
// The approved rates of a currency over time.
export function RateChart({ row, t }) {
  if (row.base) return null;
  const rates = row.rates.toReversed();
  const heading = <h2>{t("Rate over time")}</h2>;
  if (rates.length < 2)
    return (
      <section className="panel padBox">
        {heading}
        <p className="muted">{t("The chart starts with the second rate.")}</p>
      </section>
    );
  const day = (r) => Date.parse(r.on),
    from = day(rates[0]),
    span = day(rates.at(-1)) - from,
    values = rates.map((r) => r.ratePaise),
    low = Math.min(...values),
    high = Math.max(...values);
  const points = rates.map((r) => ({
    ...r,
    x: 8 + (284 * (day(r) - from)) / span,
    y: high === low ? 40 : 8 + (64 * (high - r.ratePaise)) / (high - low),
  }));
  return (
    <section className="panel padBox">
      {heading}
      <figure className="finRateLine">
        <svg
          viewBox="0 0 300 80"
          role="img"
          aria-label={
            t("Rate over time") +
            ": " +
            rates
              .map((r) => fullDate(r.on) + " " + cash(r.ratePaise))
              .join(", ")
          }
        >
          <polyline points={points.map((p) => p.x + "," + p.y).join(" ")} />
          {points.map((p) => (
            <circle key={p.on} cx={p.x} cy={p.y} r="3">
              <title>{fullDate(p.on) + " · " + cash(p.ratePaise)}</title>
            </circle>
          ))}
        </svg>
        <figcaption>
          {[rates[0], rates.at(-1)].map((r) => (
            <span key={r.on}>
              {fullDate(r.on)}
              <b>{cash(r.ratePaise)}</b>
            </span>
          ))}
        </figcaption>
      </figure>
    </section>
  );
}
// Partners that Finance pays under a TDS section.
export function Vendors({ row, t }) {
  return (
    <section className="panel padBox">
      <h2>
        {t("Used by")} · {row.vendors.length} {t("vendors")}
      </h2>
      {row.vendors.length ? (
        row.vendors.map((v) => (
          <p key={v.code}>
            {v.code} · {v.name}
          </p>
        ))
      ) : (
        <p className="muted">
          {t("No partner has this section. It is chosen on the partner.")}
        </p>
      )}
    </section>
  );
}
