import { useState } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Search,
  Settings,
  ShieldCheck,
} from "lucide-react";
import {
  changeStates,
  changesPath,
  coolingKey,
  gstStateNames,
  msmeCategories,
  partnerOptionsPath,
  registerFilters,
  statutoryPath,
} from "../../../../shared/partners";
import { mdmReports } from "../../../../shared/mdmReports";
import { api } from "../../../platform/api/client";
import { DownloadButtons } from "../../../platform/print/DownloadButtons";
import { reportDocument } from "../../../platform/print/reportDocument";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Word } from "../../ctr/labourParts";
import { PartnerChange } from "./PartnerChange";
import { ChangeState, PartnerRecord } from "./PartnerRecord";
import { Badge, Failed, listPath, useSend, useWords } from "./parts";
const Loading = ({ error, t }) => (
  <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
);
// The whole list on paper, not only the page that is open.
function Downloads({ reportKey, actor, scope, t }) {
  const r = mdmReports.find((x) => x.key === reportKey);
  async function load() {
    const rows = [];
    let first = null;
    do {
      const next = await api("mdm/" + r.path, {
        project: scope,
        query: { page: String(rows.length / 500 + 1), size: "500" },
      });
      first ??= next;
      rows.push(...next.rows);
      if (!next.rows.length) break;
    } while (rows.length < first.total);
    return reportDocument({
      key: r.key,
      chain: "items",
      title: r.title,
      project: !scope || scope === "all" ? "All" : scope,
      period: new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      }),
      filters: "",
      query: {},
      user: actor,
      approved: false,
      columns: first.columns,
      rows,
      totals: first.totals,
    });
  }
  return <DownloadButtons report={load} t={t} />;
}
const Projects = ({ d, scope, t, change }) =>
  d.projects.length > 1 && (!scope || scope === "all") ? (
    <select
      aria-label={t("Project")}
      value=""
      onChange={(e) => change(e.target.value)}
    >
      <option value="">{t("All projects")}</option>
      {d.projects.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  ) : null;
const Turn = ({ d, page, move, t }) =>
  d.total > d.size && (
    <div className="partnerTurn">
      <button
        type="button"
        aria-label={t("Previous")}
        disabled={page === 1}
        onClick={() => move(page - 1)}
      >
        <ChevronLeft size={18} />
      </button>
      {page} / {Math.ceil(d.total / d.size)}
      <button
        type="button"
        aria-label={t("Next")}
        disabled={page * d.size >= d.total}
        onClick={() => move(page + 1)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
// Every partner with its numbers, and what is missing or soon over.
function Register({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(1079),
    { search = "", page = "1" } = route.listParams,
    filter = Object.hasOwn(registerFilters, route.q) ? route.q : "",
    show = (more, project = scope) =>
      go(
        statutoryPath,
        "All",
        "",
        project,
        Object.fromEntries(
          Object.entries({ q: filter, search, ...more }).filter(([, v]) => v),
        ),
      ),
    { data: d, error } = useServerData(
      true,
      "mdm/partners",
      scope || "all",
      { filter, search, page },
      "",
      true,
    ),
    open = (code, project) => go(statutoryPath, "All", code, project);
  return (
    <div className="jmsPage jmsStack notePage partnerPage">
      <PageHeader
        title={t("Partner tax and bank")}
        t={t}
        glyph={<ShieldCheck />}
        back={() => go(listPath, "All", "", scope)}
        more={
          <>
            <button
              type="button"
              className="deskAction"
              onClick={() => go(changesPath, "All", "", scope)}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
              {t("Partner changes")}
            </button>
            <button
              type="button"
              onClick={() => go(partnerOptionsPath, "All", "", scope)}
            >
              <Settings size={16} aria-hidden="true" />
              {t("Options")}
            </button>
          </>
        }
      />
      {!d ? (
        <Loading {...{ error, t }} />
      ) : (
        <>
          <DeskTabs label={t("Partners")}>
            {Object.entries(registerFilters).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === filter}
                onClick={() => show({ q: key })}
              >
                {t(label)} {d.counts[key]}
              </button>
            ))}
          </DeskTabs>
          <div className="partnerTools">
            <form
              key={search}
              className="partnerSearch"
              onSubmit={(e) => {
                e.preventDefault();
                show({
                  search: String(
                    new FormData(e.currentTarget).get("term"),
                  ).trim(),
                });
              }}
            >
              <input
                name="term"
                type="search"
                defaultValue={search}
                maxLength={100}
                placeholder={t("Name, code, PAN or GSTIN")}
                aria-label={t("Name, code, PAN or GSTIN")}
              />
              <button aria-label={t("Search")}>
                <Search size={18} />
              </button>
            </form>
            <Projects {...{ d, scope, t }} change={(p) => show({}, p)} />
          </div>
          <section className="noteCard">
            {!d.rows.length ? (
              <p className="noteEmpty" role="status">
                {t("No partners here")}
              </p>
            ) : phone ? (
              d.rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="workRow closingItem"
                  onClick={() => open(r.code, r.project)}
                >
                  <span>
                    <b>{r.name}</b>
                    <small>
                      {[
                        t(r.kind),
                        r.pan && t("PAN") + " " + r.pan,
                        r.last4 && t("Bank") + " •••• " + r.last4,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <span className="closingState">
                    <Badge state={r.badge} t={t} />
                    {r.waiting && <small>{r.waiting}</small>}
                  </span>
                </button>
              ))
            ) : (
              <table className="partnerTable">
                <thead>
                  <tr>
                    {[
                      "Partner",
                      "PAN ending",
                      "GST states",
                      "MSME",
                      "Certificate to",
                      "Bank account",
                      "Status",
                    ].map((h) => (
                      <th key={h}>{t(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr
                      key={r.id}
                      className="workRow"
                      onClick={() => open(r.code, r.project)}
                    >
                      <td>
                        <b>{r.name}</b>
                        <small>
                          <button
                            type="button"
                            className="noteOpen"
                            aria-label={r.code + " · " + r.name}
                            onClick={(e) => {
                              e.stopPropagation();
                              open(r.code, r.project);
                            }}
                          >
                            {r.code}
                          </button>
                          {t(r.kind)}
                        </small>
                      </td>
                      <td className="partnerEnd">{r.pan || "—"}</td>
                      <td>
                        {r.states.map((c) => gstStateNames[c]).join(", ") ||
                          "—"}
                      </td>
                      <td className="partnerEnd">
                        {r.msme ? t(msmeCategories[r.msme]) : "—"}
                      </td>
                      <td className="partnerEnd">{dates(r.ldcTo)}</td>
                      <td>
                        {r.last4 ? (
                          <>
                            <span className="partnerEnd">•••• {r.last4}</span>
                            <small>{r.bank}</small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <Badge state={r.badge} t={t} />
                        {r.waiting && <small>{r.waiting}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <Turn
            {...{ d, t }}
            page={+page}
            move={(n) => show({ page: String(n) })}
          />
          <Downloads
            reportKey="partner-statutory"
            {...{ actor, scope: scope || "all", t }}
          />
        </>
      )}
    </div>
  );
}
function ChangeList({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    { page = "1" } = route.listParams,
    state = Object.hasOwn(changeStates, route.q) ? route.q : "",
    show = (more, project = scope) =>
      go(
        changesPath,
        "All",
        "",
        project,
        Object.fromEntries(
          Object.entries({ q: state, ...more }).filter(([, v]) => v),
        ),
      ),
    { data: d, error } = useServerData(
      true,
      "mdm/partner-changes",
      scope || "all",
      { state, page },
      "",
      true,
    );
  return (
    <div className="jmsPage jmsStack notePage partnerPage">
      <PageHeader
        title={t("Partner changes")}
        t={t}
        glyph={<ArrowLeftRight />}
        back={() => go(statutoryPath, "All", "", scope)}
      />
      {!d ? (
        <Loading {...{ error, t }} />
      ) : (
        <>
          <DeskTabs label={t("Partner changes")}>
            {["", "SUBMITTED", "RETURNED", "APPROVED"].map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === state}
                onClick={() => show({ q: key })}
              >
                {t(
                  { "": "All", SUBMITTED: "Waiting" }[key] ?? changeStates[key],
                )}
              </button>
            ))}
          </DeskTabs>
          <Projects {...{ d, scope, t }} change={(p) => show({}, p)} />
          <section className="noteCard">
            {!d.rows.length && (
              <p className="noteEmpty" role="status">
                {t("No changes here")}
              </p>
            )}
            {d.rows.map((r) => (
              <button
                key={r.id}
                type="button"
                className="workRow closingItem"
                onClick={() => go(changesPath, "All", r.id, r.project)}
              >
                <span>
                  <b>{r.name}</b>
                  <small>
                    {r.reference} · {r.kinds.map((k) => t(k)).join(", ")}
                    {r.last4 && " · •••• " + r.last4}
                  </small>
                  <small>
                    {r.maker} · {dates(r.madeOn)}
                  </small>
                </span>
                <span className="closingState">
                  <ChangeState r={r} t={t} />
                </span>
              </button>
            ))}
          </section>
          <Turn
            {...{ d, t }}
            page={+page}
            move={(n) => show({ page: String(n) })}
          />
          <Downloads
            reportKey="partner-changes"
            {...{ actor, scope: scope || "all", t }}
          />
        </>
      )}
    </div>
  );
}
function Options({ actor, go, scope }) {
  const { t } = useWords(actor),
    [rev, bump] = useState(0),
    [asked, ask] = useState(null),
    { data: d, error } = useServerData(
      true,
      "mdm/partner-settings",
      "",
      undefined,
      String(rev),
      true,
    ),
    {
      busy,
      error: failed,
      send,
    } = useSend(() => {
      ask(null);
      bump((n) => n + 1);
    }),
    days = {
      key: coolingKey,
      label: "Days before the first payment to a new account",
    };
  const line = (o, word, on) => (
    <div className="noteRow partnerOption" key={o.key} data-option={o.key}>
      <span>{t(o.label)}</span>
      <b>
        <Word t={t} text={word} good={on} plain={!on && word !== "Off"} />
        {d.canChange && (
          <button type="button" onClick={() => ask(o)}>
            {t("Change")}
          </button>
        )}
      </b>
    </div>
  );
  return (
    <div className="jmsPage jmsStack notePage partnerPage">
      <PageHeader
        title={t("Partner options")}
        t={t}
        glyph={<Settings />}
        back={() => go(statutoryPath, "All", "", scope)}
      />
      {!d ? (
        <Loading {...{ error, t }} />
      ) : (
        <section className="noteCard">
          {d.options.map((o) => line(o, o.on ? "On" : "Off", o.on))}
          {line(days, t("{n} days", { n: d.coolingDays }), false)}
          <p className="noteWords muted">
            <small>
              {t(
                "These options hold for the whole company. Finance changes them.",
              )}
            </small>
          </p>
        </section>
      )}
      {asked && (
        <Overlay title={asked.label} close={() => ask(null)} t={t}>
          <form
            className="jmsPage jmsStack noteForm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget),
                value = String(f.get("value"));
              send((key) =>
                api("mdm/partner-settings", {
                  method: "PUT",
                  key,
                  body: {
                    key: asked.key,
                    value:
                      asked.key === coolingKey ? Number(value) : value === "on",
                    reason: String(f.get("reason")).trim(),
                  },
                }),
              );
            }}
          >
            <label>
              {t(asked.key === coolingKey ? "Days|field" : "Status")}
              {asked.key === coolingKey ? (
                <input
                  name="value"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="60"
                  step="1"
                  required
                  defaultValue={d.coolingDays}
                />
              ) : (
                <select name="value" defaultValue={asked.on ? "on" : "off"}>
                  <option value="on">{t("On")}</option>
                  <option value="off">{t("Off")}</option>
                </select>
              )}
            </label>
            <label>
              {t("Reason")}
              <textarea
                name="reason"
                rows={2}
                required
                minLength={5}
                maxLength={200}
              />
            </label>
            <Failed t={t} words={failed} />
            <div className="noteActs">
              <button type="button" onClick={() => ask(null)}>
                {t("Close")}
              </button>
              <button className="primary" disabled={busy}>
                {t("Save")}
              </button>
            </div>
          </form>
        </Overlay>
      )}
    </div>
  );
}
export default function PartnerPages(props) {
  const { path, id, tab } = props.route;
  if (path === partnerOptionsPath) return <Options {...props} />;
  if (path === changesPath)
    return id ? (
      <PartnerChange key={id} {...props} />
    ) : (
      <ChangeList {...props} />
    );
  return id ? (
    <PartnerRecord key={id + tab} {...props} />
  ) : (
    <Register {...props} />
  );
}
