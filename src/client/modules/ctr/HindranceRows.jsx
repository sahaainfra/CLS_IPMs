// The hindrances of the site behind the days of a subcontractor: its own, which
// count against it, and those of others on its work, which are left out.
import { hindranceCauses } from "../../../shared/site";
import { dayCount } from "../../../shared/siteHindrance";
export function HindranceRows({ register, t }) {
  if (!register?.rows.length) return null;
  return [
    ["Days lost by this subcontractor", true, register.causedMilli],
    ["Days lost by others on its work", false, register.otherMilli],
  ].map(([label, caused, milli]) => {
    const rows = register.rows.filter((h) => h.caused === caused);
    return (
      rows.length > 0 && (
        <div key={label} data-hindrances={caused ? "caused" : "others"}>
          <strong>
            {t(label)} · {dayCount(milli)}
          </strong>
          {rows.map((h) => (
            <div key={h.id}>
              {h.reference} · {h.title} · {t(hindranceCauses[h.cause])} · {dayCount(h.daysMilli)}{" "}
              {t(h.daysMilli === 1000 ? "day" : "days")}
            </div>
          ))}
        </div>
      )
    );
  });
}
