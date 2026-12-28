import { useEffect, useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { cash } from "../../../shared/rupees";
import { coaView, resourceTypes, setupPath } from "../../../shared/finance";
import { finText, fullDate } from "./words";
import "./finance.css";
const ruleName = (rule) =>
  rule.startsWith("CATEGORY ")
    ? "Category"
    : {
        RESOURCE: "Resource type",
        OVERRIDE: "Override",
        NO_CODE: "No cost code",
        KEEP: "Keeps its code",
      }[rule];
const step = 200;
export default function WbsMapping({ actor, go, scope }) {
  const t = finText(actor.language),
    phone = usePhone();
  const [chosen, choose] = useState(""),
    [rules, setRules] = useState(undefined),
    [data, set] = useState(null),
    [error, fail] = useState(null),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [turn, refresh] = useState(0);
  const [query, search] = useState(""),
    [changesOnly, only] = useState(true),
    [head, pick] = useState(""),
    [shown, show] = useState(step),
    [selected, select] = useState("");
  const project = scope === "all" ? chosen : scope;
  const request = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    api("fin/wbs-mapping/preview", {
      method: "POST",
      body: { projectId: project || undefined, rules },
      signal: controller.signal,
    })
      .then((d) => {
        if (controller.signal.aborted) return;
        set(d);
        fail(null);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e);
      });
    return () => controller.abort();
  }, [project, rules, turn]);
  // Another project has its own rules.
  useEffect(() => {
    setRules(undefined);
    say("");
  }, [project]);
  const home = () => go(actor.permissions.includes(coaView) ? setupPath : "/");
  const title = t("WBS to Cost Codes");
  if (!data)
    return (
      <div className="finMaster">
        <PageHeader t={t} title={title} back={home} />
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <div className="panel padBox" role="status">
            {t("Loading")}
          </div>
        )}
      </div>
    );
  const { counts, budget, open, draft } = data;
  const after = data.heads.reduce((n, h) => n + h.afterPaise, 0),
    agrees = after === data.totalPaise,
    waits = open && !draft;
  // The same values sent again are the same request.
  async function send(path, body, method = "POST") {
    const signature = JSON.stringify([path, body]);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    lock(true);
    say("");
    try {
      const done = await api(path, {
        method,
        body,
        key: request.current.key,
      });
      request.current = null;
      return done;
    } catch (e) {
      say(e.message);
      return null;
    } finally {
      lock(false);
    }
  }
  const saved = data.rules.map(({ section, appliesTo, costCode }) => ({
    section,
    appliesTo,
    costCode,
  }));
  async function save() {
    const done = await send(
      "fin/wbs-mapping/rules",
      { projectId: data.project, rules: saved },
      "PUT",
    );
    if (!done) return;
    setRules(undefined);
    refresh((n) => n + 1);
    say("The proposal is saved");
  }
  async function make() {
    const done = await send("fin/wbs-mapping/apply", {
      projectId: data.project,
      rules: saved,
      draft: draft?.version,
    });
    if (!done) return;
    setRules(undefined);
    refresh((n) => n + 1);
  }
  async function submit() {
    const done = await send("bud/budgets/" + draft.id + "/submit", {
      projectId: data.project,
      version: draft.version,
    });
    if (!done) return;
    refresh((n) => n + 1);
    say("Sent for approval");
  }
  const codeHead = new Map(data.codeHeads);
  const words = query.trim().toLowerCase();
  const rows = data.lines.filter(
    (l) =>
      (!changesOnly || l.changes) &&
      (!head || codeHead.get(l.to) === head || codeHead.get(l.from) === head) &&
      (!words ||
        [l.wbs, l.resource, l.item, l.from, l.to]
          .join(" ")
          .toLowerCase()
          .includes(words)),
  );
  const section = (wbs) => wbs.split(".").slice(0, 2).join(".") || "";
  const names = new Map(data.sections.map((s) => [s.code, s.name]));
  const grouped = [
    ...new Set(rows.slice(0, shown).map((l) => section(l.wbs))),
  ].map(
    (code) =>
      /** @type {[string, any[]]} */ ([
        code,
        rows.slice(0, shown).filter((l) => section(l.wbs) === code),
      ]),
  );
  const primary = data.canApply && budget && !waits && (
    <button
      className={draft ? "" : "primary"}
      disabled={busy || !agrees || (!draft && !counts.change && !counts.noCode)}
      onClick={make}
    >
      {t(draft ? "Write the codes again" : "Make the revision")}
    </button>
  );
  const keep = data.canApply && (waits || rules !== undefined) && (
    <button disabled={busy || rules === undefined} onClick={save}>
      {t("Save the proposal")}
    </button>
  );
  return (
    <div className="finMaster finWbs">
      <PageHeader
        t={t}
        title={title}
        parent={t("Finance set-up")}
        back={home}
        project={
          scope === "all" &&
          data.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={data.project}
              onChange={(e) => choose(e.target.value)}
            >
              {data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
        primary={primary}
        secondary={phone ? null : keep}
        phoneAction
      />
      {error && <ApiState error={error} t={t} />}
      {message && (
        <p className="panel padBox" role="status">
          {t(message)}
        </p>
      )}
      {waits && (
        <p className="panel padBox finWarning">
          {t("Waits until Rev " + open.revision + " is decided")} ·{" "}
          {open.reference}
        </p>
      )}
      {draft && (
        <section className="panel padBox finDraft">
          <p>
            <b>
              {draft.reference} · {t("Rev")} {draft.revision}
            </b>{" "}
            ·{" "}
            {t(
              draft.unchanged
                ? "Total and margin unchanged"
                : "The total or the margin differs",
            )}{" "}
            · {cash(draft.totalPaise)} · {draft.marginPct} %
          </p>
          <div className="finButtons">
            <button
              onClick={() => go("/bud/budget", "All", draft.id, data.project)}
            >
              {t("Open the budget")}
            </button>
            <button
              className="primary"
              disabled={busy || !draft.unchanged}
              onClick={submit}
            >
              {t("Send for approval")}
            </button>
          </div>
        </section>
      )}
      {!budget ? (
        <p className="panel padBox">{t("No approved budget")}</p>
      ) : (
        <>
          <section className="panel padBox">
            <dl className="facts">
              {[
                ["Budget", budget.reference + " · Rev " + budget.revision],
                ["Lines", counts.lines],
                ["Change", counts.change],
                ["Stay", counts.keep],
                ["No cost code", counts.noCode],
                ["Total", cash(data.totalPaise)],
                ["Margin", data.marginPct + " %"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="finSplit">
            <div className="finSide">
              <Heads data={data} after={after} agrees={agrees} t={t} />
              <Rules data={data} saved={saved} setRules={setRules} t={t} />
            </div>
            <div>
              <Toolbar
                t={t}
                active={!changesOnly || !!head}
                search={
                  <input
                    type="search"
                    value={query}
                    maxLength={80}
                    aria-label={t("Search WBS, resource or code")}
                    placeholder={t("Search WBS, resource or code")}
                    onChange={(e) => search(e.target.value)}
                  />
                }
                filters={
                  <>
                    <button
                      aria-pressed={changesOnly}
                      onClick={() => only(!changesOnly)}
                    >
                      {t("Changes only")}
                    </button>
                    <select
                      aria-label={t("Cost head")}
                      value={head}
                      onChange={(e) => pick(e.target.value)}
                    >
                      <option value="">{t("All cost heads")}</option>
                      {data.heads
                        .filter((h) => /^\d/.test(h.head))
                        .map((h) => (
                          <option key={h.head} value={h.head}>
                            {t(h.name)}
                          </option>
                        ))}
                    </select>
                  </>
                }
              />
              {rows.length ? (
                <TreeTable
                  columns={[
                    "WBS and resource",
                    "Item",
                    "Amount",
                    "Cost code",
                    "Rule used",
                  ].map(t)}
                  selected={selected}
                  select={(id) => select(id === selected ? "" : id)}
                  groups={grouped.map(([code, items]) => ({
                    id: code || "project",
                    label: code
                      ? code + " · " + (names.get(code) ?? "")
                      : t("Project level"),
                    items: items.map((l) => {
                      const change = l.changes
                        ? l.from + " → " + (l.to || "—")
                        : l.to || "—";
                      return {
                        id: l.id,
                        title: [l.wbs, l.resource].filter(Boolean).join(" · "),
                        detail: change + " · " + cash(l.amountPaise),
                        status: t(ruleName(l.rule)),
                        tone: l.changes ? "Waiting" : "",
                        cells: [
                          l.item || "—",
                          cash(l.amountPaise),
                          change,
                          t(ruleName(l.rule)),
                        ],
                      };
                    }),
                  }))}
                />
              ) : (
                <p className="panel padBox">{t("No matching records")}</p>
              )}
              {rows.length > shown && (
                <button onClick={() => show(shown + step)}>
                  {t("Show more")} · {rows.length - shown}
                </button>
              )}
            </div>
          </div>
        </>
      )}
      <PhoneActionBar t={t}>
        {primary}
        {keep}
      </PhoneActionBar>
    </div>
  );
}
function Heads({ data, after, agrees, t }) {
  const phone = usePhone();
  const note = (
    <p className={agrees ? "muted" : "finWarning"}>
      {t(agrees ? "The totals agree" : "The totals do not agree")}
    </p>
  );
  if (phone)
    return (
      <section>
        <h2>{t("Totals by cost head")}</h2>
        <div className="finHeadCards">
          {data.heads.map((h) => (
            <article className="panel" key={h.head}>
              <span className="muted">{t(h.name)}</span>
              <b>{cash(h.afterPaise)}</b>
              {h.beforePaise !== h.afterPaise && (
                <small>
                  {t("Before")} {cash(h.beforePaise)}
                </small>
              )}
            </article>
          ))}
        </div>
        {note}
      </section>
    );
  return (
    <section className="panel padBox">
      <h2>{t("Totals by cost head")}</h2>
      <table className="finTotals">
        <thead>
          <tr>
            {["Cost head", "Before", "After"].map((label, i) => (
              <th key={label} scope="col" className={i ? "num" : undefined}>
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.heads.map((h) => (
            <tr key={h.head}>
              <th scope="row">{t(h.name)}</th>
              <td className="num">{cash(h.beforePaise)}</td>
              <td className="num">{cash(h.afterPaise)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">{t("Total")}</th>
            <td className="num">{cash(data.totalPaise)}</td>
            <td className="num">{cash(after)}</td>
          </tr>
        </tbody>
      </table>
      {note}
    </section>
  );
}
// The rules of the project come before the item categories and resource types.
function Rules({ data, saved, setRules, t }) {
  const type = (key) => {
    const category = key.startsWith("ITEM:") && key.slice(5);
    return category
      ? (data.itemCategories.find((c) => c.category === category)?.name ??
          category)
      : key === "*"
        ? "Every direct line"
        : resourceTypes[key];
  };
  const [appliesTo, apply] = useState("SUBCONTRACT");
  const codes = data.costCodes.filter(
    (c) => (c.costClass === "SITE_OVERHEAD") === (appliesTo === "OVERHEAD"),
  );
  function add(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      rule = {
        section: String(form.get("section")),
        appliesTo,
        costCode: String(form.get("costCode")),
      };
    setRules([
      rule,
      ...saved.filter(
        (r) => r.section !== rule.section || r.appliesTo !== appliesTo,
      ),
    ]);
  }
  return (
    <details className="panel padBox finRules">
      <summary>
        {t("Overrides")} · {saved.length}
        {data.savedAt && (
          <span className="muted">
            {" "}
            · {t("Proposal saved")} {fullDate(data.savedAt)}
          </span>
        )}
      </summary>
      {!!saved.length && (
        <ul>
          {saved.map((r, i) => (
            <li key={r.section + r.appliesTo}>
              <span>
                {r.section === "*" ? t("Whole project") : r.section} ·{" "}
                {t(type(r.appliesTo))} → <b>{r.costCode}</b>
              </span>
              {data.canApply && (
                <button
                  aria-label={t("Remove") + " " + r.section + " " + r.costCode}
                  onClick={() => setRules(saved.filter((x, n) => n !== i))}
                >
                  {t("Remove")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.canApply && (
        <form className="fields finForm" onSubmit={add}>
          <label>
            {t("WBS section")}
            <select name="section">
              <option value="*">{t("Whole project")}</option>
              {data.sections.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Resource type or category")}
            <select value={appliesTo} onChange={(e) => apply(e.target.value)}>
              {[
                ...Object.keys(resourceTypes),
                "*",
                ...data.itemCategories.map((c) => "ITEM:" + c.category),
              ].map((key) => (
                <option key={key} value={key}>
                  {t(type(key))}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Cost code")}
            <select name="costCode">
              {codes.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {t(c.name)}
                </option>
              ))}
            </select>
          </label>
          <div className="finButtons">
            <button>{t("Add override")}</button>
          </div>
        </form>
      )}
    </details>
  );
}
