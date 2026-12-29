import { bases } from "../../../shared/ohp";
import { rupees } from "./common";
// The lines of the released profile in an analysis. Another percentage than the
// profile's needs its reason, and the profile stays as it is.
const changed = (l) => "fromMilli" in l && l.fromMilli !== l.pctMilli;
const inPercent = (milli, t) =>
  milli == null ? t("Worked per tender") : milli / 1000 + "%";
export function ohpBody(d) {
  const ohpChanges = (d.ohp?.lines ?? [])
    .filter(changed)
    .map(({ kind, pctMilli, reason }) => ({ kind, pctMilli, reason }));
  // Another day may have another version in force. The server knows which.
  return d.ohpDefault && !ohpChanges.length
    ? {}
    : { ohpId: d.ohp?.profileId, ohpChanges };
}
// Which released version an analysis reads. An older analysis may take one.
export function OhpPick({ d, t, change }) {
  if (!d.canEdit || d.ohpChoices.length < (d.ohp ? 2 : 1)) return null;
  return (
    <label>
      {t("Overhead and profit profile")}
      <select
        value={d.ohp?.profileId ?? ""}
        onChange={(e) =>
          // The lines of another version come with the next calculation.
          change({
            ohp: { profileId: e.target.value, lines: [] },
            ohpDefault: false,
          })
        }
      >
        {!d.ohp && (
          <option value="" disabled>
            {t("Choose")}
          </option>
        )}
        {d.ohpChoices.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function OhpLines({ d, t, change }) {
  const { lines } = d.ohp,
    amount = (l) => d.extras.find((x) => x.key === l.kind)?.amount,
    set = (l, more) =>
      change({
        ohp: {
          ...d.ohp,
          lines: lines.map((x) => (x.kind === l.kind ? { ...x, ...more } : x)),
        },
      });
  return (
    <>
      <OhpPick {...{ d, t, change }} />
      {lines.map((l) => (
        <div className="estLine ohpEstLine" key={l.kind}>
          {d.canEdit ? (
            <div>
              <label>
                {t(l.name)} %
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.001"
                  value={l.pctMilli == null ? "" : l.pctMilli / 1000}
                  onChange={(e) =>
                    set(l, {
                      pctMilli: Math.round(Number(e.target.value) * 1000),
                      fromMilli: "fromMilli" in l ? l.fromMilli : l.pctMilli,
                    })
                  }
                />
              </label>
              {changed(l) && (
                <label>
                  {t("Reason for another percentage")}
                  <input
                    required
                    minLength={5}
                    maxLength={300}
                    value={l.reason ?? ""}
                    onChange={(e) => set(l, { reason: e.target.value })}
                  />
                </label>
              )}
            </div>
          ) : (
            <span>
              {t(l.name)} · {inPercent(l.pctMilli, t)}
              {changed(l) && (
                <small>
                  {t("In the profile")} {inPercent(l.fromMilli, t)} · {l.reason}
                </small>
              )}
            </span>
          )}
          <span>
            {amount(l) != null && rupees(amount(l))}
            <small>{t(bases[l.basis])}</small>
          </span>
        </div>
      ))}
    </>
  );
}
