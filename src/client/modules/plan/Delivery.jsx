import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { FigureTile } from "../../platform/workdesk/HomeWidgets";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { Switch, Pending } from "../bud/common";
import { Table } from "../bud/Components";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { ApprovalProtocol } from "../../platform/workflow/ApprovalProtocol";
import { cash } from "../../../shared/rupees";
import { PlanText, planText, usePlanText } from "./text";
import { day } from "./home/homeConfig";
import Photos from "./Photos";
import "./home/plan.css";
import "./pages.css";
import { todayIST } from "../../../shared/today.js";

const display = (v, c) =>
  v == null
    ? "—"
    : c.type === "money"
      ? cash(v)
      : c.type === "date"
        ? day(v)
        : v;
async function documentFor(data, actor, project, query) {
  const convert = (row) =>
    Object.fromEntries(
      data.columns.map((c) => [
        c.key,
        c.type === "money" && row[c.key] != null
          ? row[c.key] / 100
          : (row[c.key] ?? ""),
      ]),
    );
  const photos = {};
  for (const [id, url] of Object.entries(data.thumbnails)) {
    const res = await fetch(String(url));
    if (!res.ok) throw Error("Photo unavailable");
    photos[id] = new Uint8Array(await res.arrayBuffer());
  }
  return reportDocument({
    key: "planning-" + data.key,
    chain: data.chain,
    title: [data.title, data.stamp].filter(Boolean).join(" · "),
    company: { name: actor.companyName },
    user: actor,
    project,
    period: [query.from, query.to].filter(Boolean).join(" – ") || "Since start",
    query: { ...query, digest: data.digest },
    filters: [project, data.note].filter(Boolean).join(" · "),
    paise: true,
    columns: data.columns,
    rows: data.rows.map(convert),
    totals: convert(data.totals),
    ...data.single,
    ...(Object.keys(photos).length ? { photos } : {}),
  });
}
function Reports({ actor, project, t, route, retry, refresh }) {
  const phone = usePhone();
  const catalog = useServerData(true, "plan/reports", project, {}, refresh);
  const [selected, pick] = useState(route.id || ""),
    [filters, set] = useState(
      /^\d{4}-(0[1-9]|1[012])$/.test(route.q)
        ? {
            from: route.q + "-01",
            to: new Date(Date.UTC(+route.q.slice(0, 4), +route.q.slice(5), 0))
              .toISOString()
              .slice(0, 10),
          }
        : {},
    );
  const c = catalog.data,
    key = c?.reports.find((r) => r.key === selected)?.key || c?.reports[0]?.key;
  const scheduleId =
    filters["scheduleId"] ||
    c?.schedules.find((s) => s.state === "APPROVED")?.id;
  const query = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v),
  );
  const report = useServerData(
    !!key,
    key === "programme" && scheduleId
      ? "plan/schedules/" + scheduleId + "/print"
      : "plan/reports/" + key,
    project,
    query,
    refresh,
  );
  const attr = (k) => ({
    value: filters[k] || "",
    onChange: (e) => set({ ...filters, [k]: e.target.value }),
  });
  const d = report.data;
  if (!c) return <Pending error={catalog.error} retry={retry} t={t} />;
  return (
    <>
      <div className="stats">
        {[
          ["Forecast finish", day(c.forecast, phone)],
          ["Milestones late", c.late],
          ["PPC last week", c.ppc == null ? "—" : c.ppc + "%"],
          ["Waiting for approval", c.waiting],
        ].map(([label, v]) => (
          <FigureTile key={label} label={t(label)} phoneLabel={label === "Milestones late" ? t("Late") : undefined} value={v} />
        ))}
      </div>
      <Toolbar
        t={t}
        active={Object.values(query).length > 0}
        search={
          <select
            aria-label={t("Report")}
            value={key}
            onChange={(e) => {
              pick(e.target.value);
              set({});
            }}
          >
            {c.reports.map((r) => (
              <option key={r.key} value={r.key}>
                {t(r.title)}
              </option>
            ))}
          </select>
        }
        filters={
          <>
            {[
              ...([
                "programme",
                "activities",
                "critical",
                "quality",
                "milestones",
                "histogram",
                "ld",
                "material-plan",
                "cost",
              ].includes(key)
                ? [["scheduleId", "Schedule version", c.schedules]]
                : []),
              ...([
                "revisions",
                "compare",
                "revision-summary",
                "milestones",
                "ld",
              ].includes(key)
                ? [["baselineId", "Baseline revision", c.baselines]]
                : []),
              ...(["tia", "claim"].includes(key)
                ? [["delayId", "Delay", c.delays]]
                : []),
              ...(key === "compare"
                ? [["otherId", "From revision", c.baselines]]
                : []),
            ].map(
              ([k, label, list]) =>
                !!list.length && (
                  <label key={k}>
                    {t(label)}
                    <select {...attr(k)}>
                      <option value="">{t("Default")}</option>
                      {list.map((d) => (
                        <option value={d.id} key={d.id}>
                          {d.reference} · {t(d.state)}
                        </option>
                      ))}
                    </select>
                  </label>
                ),
            )}
            {["claim", "delay-summary"].includes(key) && (
              <label className="tick">
                <input
                  type="checkbox"
                  checked={!!filters["includeOpen"]}
                  onChange={(e) =>
                    set(
                      Object.assign({}, filters, {
                        includeOpen: e.target.checked ? "1" : "",
                      }),
                    )
                  }
                />
                {t("Include not approved")}
              </label>
            )}
            <div className="deliveryDates">
              <label>
                {t("From")}
                <input type="date" {...attr("from")} />
              </label>
              <label>
                {t("To")}
                <input type="date" {...attr("to")} />
              </label>
            </div>
          </>
        }
      />
      {!d ? (
        <Pending error={report.error} retry={retry} t={t} />
      ) : (
        <section className="panel padBox stack">
          <div className="planHead">
            <h2>
              {t(d.title)} · {d.totals.count} {t(d.stamp)}
            </h2>
            <DownloadButtons
              report={() => documentFor(d, actor, project, query)}
            />
          </div>
          {d.note && <p role="note">{t(d.note)}</p>}
          <Table
            heads={d.columns.map((c) => t(c.label))}
            rows={d.rows
              .slice(0, 10)
              .map((r) =>
                d.columns.map((c) =>
                  d.thumbnails[r[c.key]] ? (
                    <img
                      width="72"
                      alt={r.caption}
                      src={d.thumbnails[r[c.key]]}
                    />
                  ) : ["title", "caption"].includes(c.key) ? (
                    r[c.key]
                  ) : (
                    t(display(r[c.key], c))
                  ),
                ),
              )}
          />
        </section>
      )}
    </>
  );
}
// Plans of other months that use the same budget line.
function OtherMonths({ gate, unit }) {
  const t = usePlanText();
  return (
    <>
      {gate.plannedMilli > 0 && (
        <small>
          {gate.plannedMilli / 1000} {unit}{" "}
          {t("in approved plans of other months")}
        </small>
      )}
      {gate.waitingMilli > 0 && (
        <small className="revLater">
          {gate.waitingMilli / 1000} {unit}{" "}
          {t("waiting for approval in other months, not counted yet")}
        </small>
      )}
    </>
  );
}
function Resource({ d, month, run, t, initial }) {
  const [id, select] = useState(initial || ""),
    [preview, show] = useState(null);
  const a = d.tasks.find((x) => x.id === id);
  async function submit(e) {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.currentTarget));
    const line = {
      ...b,
      unit:
        d.items.find((i) => i.wbsCode === a.wbs_code && i.item === b.item)
          ?.unit || b.unit,
      quantityMilli: Math.round(Number(b.quantity) * 1000),
      deliveryMonth: b.deliveryMonth || null,
    };
    const path = "activities/" + id + "/resources";
    const v = await run(path, { ...line, preview: !preview }, "PUT", !!preview);
    show(preview ? null : v);
  }
  return (
    <details open={!!initial} className="panel padBox">
      <summary>{t("Activity resources")}</summary>
      <form className="fields" onChange={() => show(null)} onSubmit={submit}>
        <label>
          {t("Activity")}
          <select required value={id} onChange={(e) => select(e.target.value)}>
            <option value="">{t("Choose activity")}</option>
            {d.tasks.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Kind")}
          <select name="kind">
            <option value="Material">{t("Material")}</option>
            <option value="Labour">{t("Labour")}</option>
            <option value="Plant">{t("Plant")}</option>
          </select>
        </label>
        <label>
          {t("Item")}
          <input required name="item" list="materials" />
        </label>
        <datalist id="materials">
          {d.items
            .filter((i) => i.wbsCode === a?.wbs_code)
            .map((i, n) => (
              <option key={n}>{i.item}</option>
            ))}
        </datalist>
        <label>
          {t("Quantity")}
          <input
            type="number"
            step=".001"
            min=".001"
            required
            name="quantity"
          />
        </label>
        <label>
          {t("Unit")}
          <input name="unit" required />
        </label>
        <label>
          {t("Delivery month (optional)")}
          <input type="month" name="deliveryMonth" placeholder={month} />
        </label>
        {preview && (
          <strong>
            {preview.wbsCode} · {t(preview.gate.result)} ·{" "}
            {cash(preview.amountPaise)}
          </strong>
        )}
        {preview && <OtherMonths gate={preview.gate} unit={preview.unit} />}
        <button
          className="primary"
          disabled={preview?.kind === "Material" && preview.gate.blocked}
        >
          {preview ? t("Save") : t("Check budget")}
        </button>
      </form>
    </details>
  );
}
function Materials({ route, project, actor, go, t, refresh, retry, hasPath }) {
  const phone = usePhone();
  const [month, set] = useState(""),
    [message, say] = useState(""),
    [busy, lock] = useState(false);
  const info = useServerData(
    true,
    "plan/material-plan",
    project,
    month ? { month } : {},
    refresh,
  );
  const period = month || info.data?.rows[0]?.month || todayIST().slice(0, 7);
  const monthly = useServerData(
    !month && !!info.data,
    "plan/material-plan",
    project,
    { month: period },
    refresh,
  );
  const d = month ? info.data : monthly.data;
  async function run(path, body, method = "POST", reload = true) {
    lock(true);
    say("");
    try {
      const result = await api("plan/" + path, {
        method,
        body: { ...body, projectId: project },
      });
      if (reload) {
        say("Saved");
        retry();
      }
      return result;
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  if (!d)
    return <Pending error={info.error || monthly.error} retry={retry} t={t} />;
  const blocked = d.rows.some((x) => x.gate.blocked);
  const actions = d.edit && !!d.rows.length && (
    <>
      <button
        disabled={busy}
        onClick={() => run("material-plan", { month: period, draft: true })}
      >
        {t("Save as Draft")}
      </button>
      <button
        className="primary"
        disabled={
          busy ||
          blocked ||
          d.plans.some((p) => ["APPROVED", "SUBMITTED"].includes(p.state))
        }
        onClick={() => run("material-plan", { month: period })}
      >
        {t("Save and send for approval")}
      </button>
    </>
  );
  return (
    <>
      <div className="planTools">
        <input
          type="month"
          aria-label={t("Month")}
          value={period}
          onChange={(e) => set(e.target.value)}
        />
        <span className="planCount">
          <strong>{cash(d.total)}</strong>
          <small>
            {t("Budget Rev")} {d.budgetRevision ?? "—"}
          </small>
        </span>
        <button
          onClick={() =>
            go("/plan/reports", "All", "material-plan", project, { q: period })
          }
        >
          {t("Excel · PDF")}
        </button>
      </div>
      {message && <p role="status">{t(message)}</p>}
      <div className="materialGrid panel planRecords">
        {d.rows.map((x, i) => {
          const r = x.gate;
          return (
            <article key={i}>
              <div className="planHead">
                <h2>{x.item}</h2>
                <strong className={r.blocked ? "revLater" : "goodPlan"}>
                  {t(r.result)}
                </strong>
              </div>
              <small>
                {x.quantityMilli / 1000} {x.unit} ·{" "}
                {x.rate ? cash(x.amountPaise) : t("No approved rate")} ·{" "}
                {r.quantityLeft / 1000} {x.unit} {t("left before ·")}{" "}
                {(r.quantityLeft - x.quantityMilli) / 1000} {t("after ·")}{" "}
                {cash(r.balance)} {t("left · Rev")} {d.budgetRevision}
              </small>
              <OtherMonths gate={r} unit={x.unit} />
              <small>{x.activities.join(" · ")}</small>
              {x.buying && (
                <small>
                  {t("Procurement")} · {t(x.buying)}
                </small>
              )}
              {r.waiting && (
                <small>
                  {t("Waiting for a revision ·")} {r.waiting.name}
                </small>
              )}
              <div className="planTools">
                {r.blocked && r.canAmend && (
                  <button
                    onClick={() =>
                      go(
                        "/bud/budget",
                        "All",
                        r.open?.state === "DRAFT" ? r.open.id : r.budgetId,
                        project,
                        { q: [r.reasonType, x.wbsCode, x.item].join("~") },
                      )
                    }
                  >
                    {r.open?.state === "DRAFT"
                      ? t("Add to Rev " + r.open.revision)
                      : t("Start a budget revision")}
                  </button>
                )}
                {r.blocked &&
                  actor.permissions.includes("bud.check.use") &&
                  actor.permissions.includes("plan.constraint.edit") && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run("constraints", {
                          activityId: x.ids[0],
                          kind: "Material",
                          item: x.item,
                          title: x.item + " · " + r.result,
                          quantityMilli: x.quantityMilli,
                          materialMonth: period,
                          amountPaise: x.amountPaise,
                          due: period + "-01",
                        })
                      }
                    >
                      {t("Add material constraint")}
                    </button>
                  )}
              </div>
            </article>
          );
        })}
      </div>
      {!d.rows.length && <p>{t("No materials this month")}</p>}
      {d.edit && (
        <Resource initial={route.id} {...{ d, month: period, run, t }} />
      )}
      {d.plans.map((p) => (
        <details key={p.id} className="panel padBox">
          <summary>
            {p.reference} · {t(p.state)} · {p.lines.length} {t("lines")}
          </summary>
          {p.lines.map((l) => (
            <p key={l.id}>
              {l.item} · {l.quantity_milli / 1000} {l.unit} ·{" "}
              {cash(l.amount_paise)}
            </p>
          ))}
          {p.protocol && (
            <ApprovalProtocol
              docType="PLAN_MATERIAL"
              docId={p.id}
              language={actor.language}
              onChange={retry}
            />
          )}
        </details>
      ))}
      <details className="panel padBox stack">
        <summary>{t("Cost by month from the schedule")}</summary>
        <Table
          heads={["Month", "Schedule", "Budget"].map(t)}
          rows={d.months.map((m) => [
            m.month,
            cash(m.amountPaise),
            cash(m.budgetPaise),
          ])}
        />
        {d.draftBudget ? (
          <button
            onClick={async () => {
              try {
                await api(
                  "bud/budgets/" + d.draftBudget.id + "/phasing/generate",
                  {
                    method: "POST",
                    body: {
                      projectId: project,
                      method: "FROM_SCHEDULE",
                      version: d.draftBudget.version,
                    },
                  },
                );
                say("Phasing saved");
                retry();
              } catch (e) {
                say(e.message);
              }
            }}
          >
            {t("Use for the budget phasing")}
          </button>
        ) : (
          hasPath("/bud/budget") && (
            <button
              onClick={() => go("/bud/budget", "All", d.budgetId, project)}
            >
              {t("Open budget to revise phasing")}
            </button>
          )
        )}
      </details>
      {actions &&
        (phone ? (
          <PhoneActionBar t={t}>{actions}</PhoneActionBar>
        ) : (
          <div className="chips">{actions}</div>
        ))}
    </>
  );
}
export default function Delivery(props) {
  const { actor, route, scope, choose, go } = props,
    path = route.path.slice(6);
  const [version, set] = useState(0),
    refresh = String(version),
    retry = () => set((v) => v + 1);
  const t = planText(actor.language);
  const home = useServerData(true, "plan/home", scope, {}, refresh, true);
  const project = scope === "all" ? home.data?.available[0]?.code : scope;
  const Page =
    path === "photos" ? Photos : path === "reports" ? Reports : Materials;
  return (
    <PlanText.Provider value={t}>
      {" "}
      <main className="planHome planPages stack delivery">
        <PageHeader
          title={t(
            {
              photos: "Site photos",
              reports: "Planning reports",
              "material-plan": "Material plan",
            }[path],
          )}
          parent={t("Planning home")}
          back={() => go("/plan/home", "All", "", scope)}
          t={t}
          project={
            scope === "all" &&
            project && (
              <Switch
                projects={home.data.available}
                scope={project}
                {...{ choose, t }}
              />
            )
          }
        />
        {home.data && project ? (
          <>
            <Page
              key={project}
              {...props}
              {...{ project, t, refresh, retry }}
            />
          </>
        ) : (
          <Pending error={home.error} retry={retry} t={t} />
        )}
      </main>
    </PlanText.Provider>
  );
}
