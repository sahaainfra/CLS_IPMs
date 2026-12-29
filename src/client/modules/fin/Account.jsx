import { useState } from "react";
import { api } from "../../platform/api/client";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { dimensions } from "../../../shared/finance";
import { traceFlag, traceView } from "../../../shared/finTrace";
import { cash } from "../../../shared/rupees";
import { DrillPanel, sided } from "./DrillPanel";
// Mandatory in navy, not allowed in red, and a grey word when all are optional.
export function RuleChips({ row, t }) {
  const set = Object.entries(row.dimensions),
    name = Object.fromEntries(dimensions);
  return (
    <span className="finDims">
      {set.length ? (
        set.map(([key, rule]) => (
          <span key={key} data-rule={rule}>
            {t(name[key])}
            {rule === "NOT_ALLOWED" && " · " + t("Not allowed")}
          </span>
        ))
      ) : (
        <span>{t("Optional")}</span>
      )}
    </span>
  );
}
const places = [
  ["categories", "Item categories"],
  ["costCodes", "Cost codes"],
  ["postingRules", "Posting rules"],
  ["bankAccounts", "Bank accounts"],
];
function UsedBy({ code, t }) {
  const { data } = useServerData(true, "fin/accounts/" + code + "/used-by");
  if (!data) return null;
  const used = places.filter(([key]) => data[key].length);
  return (
    <section className="panel padBox">
      <h2>{t("Used by")}</h2>
      {used.length ? (
        <dl className="facts">
          {used.map(([key, label]) => (
            <div key={key}>
              <dt>
                {t(label)} · {data[key].length}
              </dt>
              <dd>
                {data[key].map((r) => (
                  <div key={r.key}>
                    {t(r.name)}
                    {r.ending && " · " + t("ending") + " " + r.ending}
                    {key === "costCodes" && " · " + r.key}
                    {r.use && <small> · {t(r.use)}</small>}
                  </div>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted">{t("Nothing points to this account yet")}</p>
      )}
    </section>
  );
}
const asked = ["PROJECT", "WBS", "COST_CENTRE", "DEPARTMENT"];
function TestPosting({ row, t }) {
  const { data } = useServerData(true, "fin/postings/choices");
  const [project, choose] = useState(""),
    [answer, set] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  if (!data) return null;
  const at = data.projects.find((p) => p.code === project);
  // The four usual dimensions, and any other one this account asks for.
  const shown = dimensions.filter(
    ([key]) => asked.includes(key) || row.dimensions[key] === "MANDATORY",
  );
  const lists = { WBS: at?.wbs ?? [], COST_CENTRE: at?.costCentres ?? [] };
  async function submit(e) {
    e.preventDefault();
    const { amount, date, ...values } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    lock(true);
    fail("");
    set(null);
    try {
      set(
        await api("fin/postings/check", {
          method: "POST",
          body: {
            account: row.code,
            amountPaise: Math.round(Number(amount) * 100),
            dimensions: values,
            ...(date && { date }),
          },
        }),
      );
    } catch (x) {
      fail(x.message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel padBox">
      <h2>{t("Test a posting")}</h2>
      <form
        className="fields finForm finTest"
        onSubmit={submit}
        onChange={() => set(null)}
      >
        {shown.map(([key, label]) => (
          <label key={key + (key in lists ? project : "")}>
            {t(label)}
            {key === "PROJECT" ? (
              <select
                name={key}
                value={project}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">{t("None")}</option>
                {data.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : key in lists ? (
              <select name={key}>
                <option value="">{t("None")}</option>
                {lists[key].map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.code} · {x.name}
                  </option>
                ))}
              </select>
            ) : (
              <input name={key} maxLength={100} autoComplete="off" />
            )}
          </label>
        ))}
        <label>
          {t("Posting date")}
          <input name="date" type="date" defaultValue={todayIST()} />
        </label>
        <label>
          {t("Amount in rupees")}
          <input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            required
          />
        </label>
        <button disabled={busy}>{t("Check")}</button>
      </form>
      {error && <p role="alert">{t(error)}</p>}
      {answer && (
        <p
          role="status"
          className={"finAnswer " + (answer.passes ? "passes" : "blocked")}
        >
          {t(answer.text)}
        </p>
      )}
      {answer && answer.revision !== null && (
        <p className="muted finRev">
          {t("Rules in force on this day")} · {t("Rev")} {answer.revision}
        </p>
      )}
      <p className="muted">{t("This only checks the rules. Nothing posts.")}</p>
    </section>
  );
}
// The figures of the account in the books. Each opens the lines behind it.
function InTheBooks({ row, t, actor, go }) {
  const allowed =
      actor.permissions.includes(traceView) && actor.flags.includes(traceFlag),
    [open, show] = useState(false),
    { data: d } = useServerData(allowed, "fin/drill", "", {
      account: row.code,
    });
  if (!d) return null;
  const say = (paise, words) => (paise == null ? t("Hidden") : words(paise));
  return (
    <section className="panel padBox">
      <h2>{t("In the books")}</h2>
      <div className="stats drillTiles">
        {[
          ["Total debit", say(d.debitPaise, cash)],
          ["Total credit", say(d.creditPaise, cash)],
          ["Balance", say(d.netPaise, (n) => sided(n, t))],
        ].map(([label, value]) => (
          <button
            key={label}
            type="button"
            data-tile={label}
            aria-haspopup="dialog"
            onClick={() => show(true)}
          >
            <span>{t(label)}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      {open && (
        <DrillPanel
          figure={{ account: row.code }}
          title={row.code + " " + t(row.name)}
          close={() => show(false)}
          {...{ actor, go }}
        />
      )}
    </section>
  );
}
export function AccountExtras({ row, t, actor, go }) {
  return (
    <>
      <InTheBooks row={row} t={t} actor={actor} go={go} />
      <TestPosting row={row} t={t} />
      <UsedBy code={row.code} t={t} />
    </>
  );
}
