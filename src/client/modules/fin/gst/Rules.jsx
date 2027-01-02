import { Scale } from "lucide-react";
import { useState } from "react";
import { gstRules, ruleKind } from "../../../../shared/gstLedgers";
import { expenseHeads } from "../../../../shared/payables";
import { settingsPath } from "../../../../shared/finOptionFields";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { useSend } from "../../proc/parts";
import { FormSheet, Reason, Wait } from "../Payments";
import { fullDate } from "../words";
// The dated rules of GST. Nobody changes one here alone: it goes as a change
// request to the Accounts Manager and the CFO.
function valueWords(code, value, lang, t) {
  if (value === null || value === undefined) return t("Not set");
  const { type } = gstRules[code];
  if (type === "SHARE")
    return say(lang, "{n} %", {
      n: (Number(value) / 100).toLocaleString("en-IN", {
        maximumFractionDigits: 2,
      }),
    });
  if (type === "DAYS")
    return say(lang, "{n} days", { n: value, count: Number(value) });
  if (type === "SWITCH") return t(value === "ON" ? "On" : "Off");
  if (type === "HEADS")
    return value
      ? value
          .split(",")
          .map((h) => t(expenseHeads[h.trim()]?.label ?? h))
          .join(", ")
      : t("None");
  return value.replaceAll(">", " → ");
}
export function Rules({ tools, frame }) {
  const { lang, t, go, scope, hasPath } = tools,
    [changing, change] = useState(null),
    [told, tell] = useState(""),
    { data: d, error } = useServerData(true, "fin/gst/rules", "", {}, "", true);
  if (!d) return frame(null, <Wait {...{ error, t }} />);
  return frame(
    null,
    <>
      <p className="accNote">
        {t(
          "Every value has its first day and is demo data until the tax adviser confirms it. Confirm with tax adviser.",
        )}
      </p>
      {told && (
        <p className="accNote" role="status">
          {say(lang, "{no} waits for approval", { no: told })}
        </p>
      )}
      <section className="accCard">
        <DeskSection
          title={t("Rules of GST")}
          icon={Scale}
          count={d.rules.length}
        >
          <ul className="accLevels gstRules">
            {d.rules.map((r) => (
              <li key={r.code} data-rule={r.code}>
                <span>
                  <b>{t(gstRules[r.code].label)}</b>
                  <small>
                    {r.from
                      ? say(lang, "From {date}", { date: fullDate(r.from) })
                      : t("Not set")}
                    {r.history.length > 1 &&
                      " · " +
                        say(lang, "{n} earlier values", {
                          n: r.history.length - 1,
                          count: r.history.length - 1,
                        })}
                  </small>
                  <span className="gstValue">
                    {valueWords(r.code, r.value, lang, t)}
                  </span>
                  {d.canPropose && (
                    <span className="prunActs">
                      <button
                        type="button"
                        className="prunSmall"
                        onClick={() => change(r)}
                      >
                        {t("Propose a change")}
                      </button>
                    </span>
                  )}
                </span>
              </li>
            ))}
            <li data-rule="BLOCKED">
              <span>
                <b>{t("Expense heads without credit, section 17(5)")}</b>
                <span className="gstValue">
                  {d.blocked.map((h) => t(expenseHeads[h].label)).join(", ") ||
                    t("None")}
                </span>
                {hasPath(settingsPath) && (
                  <span className="prunActs">
                    <button
                      type="button"
                      className="prunSmall"
                      onClick={() => go(settingsPath, "All", "", scope)}
                    >
                      {t("Open Accounts settings")}
                    </button>
                  </span>
                )}
              </span>
            </li>
            <li data-rule="RECOVERIES">
              <span>
                <b>{t("Output GST on debit notes to subcontractors")}</b>
                <small>{t("A setting of Subcontracts")}</small>
                <span className="gstValue">
                  {d.recoveries.length
                    ? t("On") + ": " + d.recoveries.join(", ")
                    : t("Off")}
                </span>
              </span>
            </li>
          </ul>
        </DeskSection>
      </section>
      {changing && (
        <Change
          {...{ r: changing, d, t }}
          close={() => change(null)}
          done={(x) => {
            change(null);
            tell(x.reference);
          }}
        />
      )}
    </>,
  );
}
function Change({ r, d, t, close, done }) {
  const { busy, send, error } = useSend("fin/", t),
    { type, label } = gstRules[r.code],
    share = type === "SHARE";
  return (
    <FormSheet
      heading="Propose a change"
      help="The earlier value stays for the days before. The Accounts Manager checks the change and the CFO approves it."
      label="Send for approval"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "changes",
          "POST",
          {
            reason: f.reason,
            items: [
              {
                kind: ruleKind,
                key: r.code,
                values: {
                  value: share
                    ? String(Math.round(Number(f.value) * 100))
                    : type === "HEADS"
                      ? d.heads.filter((h) => f["head" + h]).join(",")
                      : f.value.trim(),
                  effectiveFrom: f.from,
                  state: "ACTIVE",
                },
              },
            ],
          },
          done,
        )
      }
    >
      <p className="accNote">{t(label)}</p>
      {type === "HEADS" ? (
        <fieldset className="gstHeads">
          <legend>{t("Expense heads")}</legend>
          {d.heads.map((h) => (
            <label key={h} className="payCheck">
              <input
                type="checkbox"
                name={"head" + h}
                defaultChecked={r.value?.split(",").includes(h)}
              />
              <span>{t(expenseHeads[h].label)}</span>
            </label>
          ))}
        </fieldset>
      ) : type === "SWITCH" ? (
        <label>
          {t("Value")}
          <select name="value" defaultValue={r.value ?? "OFF"}>
            <option value="OFF">{t("Off")}</option>
            <option value="ON">{t("On")}</option>
          </select>
        </label>
      ) : (
        <label>
          {t("Value")}
          <input
            name="value"
            required
            {...(type === "ORDER"
              ? { maxLength: 200 }
              : {
                  type: "number",
                  inputMode: "decimal",
                  min: type === "DAY" ? 1 : 0,
                  step: share ? "0.01" : "1",
                  max: type === "DAY" ? 28 : undefined,
                })}
            defaultValue={
              r.value === null ? "" : share ? Number(r.value) / 100 : r.value
            }
          />
        </label>
      )}
      <label>
        {t("From")}
        <input type="date" name="from" required min={r.history[0]?.from} />
      </label>
      <Reason t={t} />
    </FormSheet>
  );
}
