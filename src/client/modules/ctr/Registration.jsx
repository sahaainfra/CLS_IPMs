import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Shell } from "../proc/parts";
import { fullDate } from "../fin/words";
import { subcontractorStates } from "../../../shared/subcontracts";
import {
  registerPath,
  changesPath,
  sections,
  tradeUnits,
} from "../../../shared/registration";
import { registrationText } from "../../../shared/i18n/registration";
import { subText } from "./words";
import { lists, roles, layout, columns, pct, shown } from "./registrationForm";
import { RegistrationEntry } from "./RegistrationEntry";
import "../fin/finance.css";
import "../proc/proc.css";
import "./subcontracts.css";
import "./registration.css";
const base = "ctr/subcontractors",
  chips = {
    "": "All",
    APPROVED: "Approved",
    WAITING: "Waiting",
    ON_HOLD: "On hold",
    DUE: "Expiring in 30 days",
    BLACKLISTED: "Blacklisted",
    RENEWAL: "Renewal due",
  };
export default function Registration({ actor, go, route, scope, hasPath }) {
  const t = registrationText(actor.language, subText(actor.language)),
    changes = route.path === changesPath,
    add = route.path === registerPath + "/new";
  const [status, filter] = useState(""),
    [trade, pick] = useState(""),
    [grade, gradeBy] = useState(""),
    [search, find] = useState(""),
    [filters, show] = useState(false),
    [version, refresh] = useState(0);
  const phone = usePhone(),
    id = route.id,
    projectId = scope === "all" && id ? undefined : scope;
  const card = useServerData(
    !!id,
    base + "/" + id,
    "",
    projectId ? { projectId } : undefined,
    String(version),
    true,
  );
  const { data, error } = useServerData(
    !id || !!card.data,
    base,
    "",
    {
      projectId: card.data?.project || scope,
      ...(!id && !add && { class: grade, trade, status }),
    },
    String(version),
    true,
  );
  const title = t(changes ? "Subcontractor changes" : "Subcontractors"),
    back = () => go(changes ? changesPath : registerPath, "All", "", scope);
  if (!data || (id && !card.data))
    return <Shell {...{ title, t, error: error || card.error, back }} />;
  const r = card.data,
    p = data.project,
    edit = route.q === "edit",
    open = (id) => go(registerPath + "/" + id, "All", "", p);
  const common = { actor, go, t, data, record: r, back, open };
  const rows = data.rows.filter(
    (row) =>
      (!changes || row.changed) &&
      [row.reference, row.name, row.code, row.city, ...row.trades]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <div className="finMaster procPage subPage scrPage">
      {data.canRegister && (add || (edit && (r?.canEdit || r?.canChange))) ? (
        <RegistrationEntry
          key={id || p}
          {...common}
          back={r ? () => open(id) : back}
        />
      ) : r ? (
        <Record
          key={id}
          {...common}
          hasPath={hasPath}
          refresh={() => refresh((x) => x + 1)}
        />
      ) : (
        <>
          <PageHeader
            t={t}
            title={title}
            parent={t("Subcontracts")}
            back={() => go("/ctr/sub")}
            primary={
              data.canRegister &&
              !changes && (
                <button
                  className="primary"
                  onClick={() => go(registerPath + "/new", "All", "", p)}
                >
                  {t("Add subcontractor")}
                </button>
              )
            }
            secondary={
              <button
                onClick={() =>
                  go(changes ? registerPath : changesPath, "All", "", p)
                }
              >
                {t(changes ? "Register" : "Changes")}
              </button>
            }
          />
          <section className="panel scrRegister">
            <div className="scrTools">
              <input
                type="search"
                aria-label={t("Search")}
                placeholder={t("Search name or number")}
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              {phone && (
                <button aria-expanded={filters} onClick={() => show(!filters)}>
                  {t("Filters")}
                  {trade || grade ? " •" : ""}
                </button>
              )}
              {(!phone || filters) && (
                <>
                  <select
                    aria-label={t("Project")}
                    value={p}
                    onChange={(e) => go(route.path, "All", "", e.target.value)}
                  >
                    {data.projects.map((x) => (
                      <option key={x.code} value={x.code}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("Trade")}
                    value={trade}
                    onChange={(e) => pick(e.target.value)}
                  >
                    <option value="">{t("All trades")}</option>
                    {Object.keys(tradeUnits).map((v) => (
                      <option key={v} value={v}>
                        {t(v)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("Class")}
                    value={grade}
                    onChange={(e) => gradeBy(e.target.value)}
                  >
                    <option value="">{t("All classes")}</option>
                    {["A", "B", "C"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
            <DeskTabs>
              {Object.entries(chips).map(([code, name]) => (
                <button
                  key={code}
                  onClick={(e) => {
                    filter(code);
                    e.currentTarget.scrollIntoView({
                      block: "nearest",
                      inline: "nearest",
                    });
                  }}
                  aria-pressed={status === code}
                >
                  {t(name)}
                </button>
              ))}
            </DeskTabs>
            <div className="scrHead">
              {[
                "Registration",
                "Name",
                "Trades",
                "Based",
                "Class",
                "TDS",
                "MSME",
                "Live orders",
                "Documents",
                "Status",
              ].map((x) => (
                <span key={x}>{t(x)}</span>
              ))}
            </div>
            {rows.map((x) => {
              const doc = x.expired
                ? x.expired + " " + t("expired")
                : x.due
                  ? x.due + " " + t("expiring")
                  : x.missing
                    ? x.missing + " " + t("missing")
                    : t("All valid");
              return (
                <div className="scrRecordLinks" key={x.id}>
                  <button className="workRow scrRow" onClick={() => open(x.id)}>
                    <span>{x.reference}</span>
                    <strong>{x.name}</strong>
                    <span>{x.trades.map(t).join(", ")}</span>
                    <span>{x.city}</span>
                    <span>{x.class && t("Class") + " " + x.class}</span>
                    <span>{x.constitution && pct(x.tds.rateBp)}</span>
                    <span>{x.msme && t(x.msme)}</span>
                    <span>{x.live}</span>
                    <span>{doc}</span>
                    <b className={x.hold ? "scrDanger" : ""}>
                      {t(
                        x.hold
                          ? "Payment on hold"
                          : x.renewal
                            ? "Renewal due"
                            : x.change
                              ? subcontractorStates[x.requestState]
                              : x.label,
                      )}
                    </b>
                  </button>
                  {hasPath("/ctr/sub-dashboard") && (
                    <button
                      aria-label={t("Open dashboard") + " · " + x.name}
                      onClick={() =>
                        go(
                          registerPath + "/" + x.id + "/dashboard",
                          "All",
                          "",
                          p,
                        )
                      }
                    >
                      {t("Dashboard")}
                    </button>
                  )}
                </div>
              );
            })}
            {!rows.length && (
              <p className="padBox">{t("No matching registrations")}</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
function Details({ f, t, only = layout.flat() }) {
  return (
    <>
      {layout.map((groups, i) => {
        const chosen = groups.filter((g) => only.includes(g));
        if (!chosen.length) return null;
        return (
          <section key={i} className="panel padBox scrSection">
            <h2>
              {String.fromCharCode(65 + i)} · {t(sections[i])}
            </h2>
            {chosen.map((g) => {
              const rows = roles[g]
                ? [f[g] || {}]
                : lists[g]
                  ? f[g] || []
                  : [f];
              return rows.map((row, j) => {
                const values = Object.entries(columns[roles[g] ? "people" : g])
                  .map(([k, l]) => [t(l.replace("*", "")), shown(k, row[k], t)])
                  .filter(([, v]) => v !== "");
                if (!values.length) return null;
                return (
                  <div key={g + j}>
                    {(roles[g] || lists[g]) && (
                      <strong>
                        {t(roles[g] || lists[g])}
                        {rows.length > 1 ? " " + (j + 1) : ""}
                      </strong>
                    )}
                    <dl className="scrFacts">
                      {values.map(([key, value]) => (
                        <div key={key}>
                          <dt>{key}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                );
              });
            })}
          </section>
        );
      })}
    </>
  );
}
function Documents({ docs, t }) {
  return (
    <section className="panel padBox scrSection">
      <h2>{t("Documents")}</h2>
      {docs.map((d) => (
        <div key={d.key} className="scrProof">
          <span>
            <strong>{t(d.label)}</strong>
            <small>{t(d.required ? "Required" : "Optional")}</small>
          </span>
          <span className={d.status === "Expired" ? "scrDanger" : ""}>
            {d.validTo && fullDate(d.validTo) + " · "}
            {t(d.status)}
          </span>
          {d.url && (
            <a className="target" href={d.url} target="_blank" rel="noreferrer">
              {t("Open")}
            </a>
          )}
        </div>
      ))}
    </section>
  );
}
const steps = {
  STEWARD: [
    ["firm", "tax", "gst"],
    ["panCard", "gst", "deed", "udyam"],
  ],
  BANK: [["bank"], ["cheque"]],
  HRMGR: [
    ["licence", "insurance"],
    ["licence", "insurance", "pf", "esi"],
  ],
  PM: [
    ["capability", "manpower", "machines", "turnover", "works"],
    ["completion"],
  ],
  COMMGR: [["limits", "rates", "people", "capability"], []],
  FIN: [
    ["tax", "lower", "bank"],
    ["lower", "cheque", "panCard"],
  ],
  DIR: [["firm", "limits"], []],
};
function Record({ record: r, actor, t, go, back, refresh, hasPath }) {
  const [tab, choose] = useState(
      r.protocol?.canAct?.length ? "Protocol" : "Details",
    ),
    [reason, explain] = useState(""),
    [blacklist, show] = useState(false),
    [error, fail] = useState("");
  const status = t(subcontractorStates[r.state]),
    step = r.protocol?.steps.find((x) => x.state === "WAITING"),
    review = r.protocol?.canAct?.length && steps[step?.code],
    edit = () => go(registerPath + "/" + r.id + "/edit", "All", "", r.project);
  const dashboard = registerPath + "/" + r.id + "/dashboard";
  async function requestBlacklist() {
    try {
      await api(base + "/" + r.id + "/changes", {
        method: "POST",
        body: { kind: "BLACKLIST", reason },
      });
      await api(base + "/" + r.id + "/submit", { method: "POST", body: {} });
      show(false);
      refresh();
      choose("Protocol");
    } catch (e) {
      fail(e.message);
      refresh();
    }
  }
  return (
    <>
      <PageHeader
        title={r.reference}
        t={t}
        parent={t("Subcontractors")}
        status={status}
        back={back}
        primary={
          (r.canEdit || r.canChange) && (
            <button className="primary" onClick={edit}>
              {t(r.canEdit ? "Edit registration" : "Request change")}
            </button>
          )
        }
        secondary={
          r.canChange && (
            <button onClick={() => show(!blacklist)}>{t("Blacklist")}</button>
          )
        }
      />
      <section className="panel padBox scrSummary">
        {r.hold && (
          <div className="scrDanger">
            {t("Payment on hold")} · {t(r.hold)}
          </div>
        )}
        <div className="scrBetween">
          <h2>{r.fields.name || r.reference}</h2>
          <button
            disabled={!hasPath("/ctr/sub-dashboard")}
            onClick={() => go(dashboard, "All", "", r.project)}
          >
            {t("Open dashboard")}
          </button>
        </div>
        <div>
          {[
            status,
            r.fields.class && t("Class") + " " + r.fields.class,
            "TDS " + t(pct(r.tds.rateBp)),
            r.validTo && t("Valid to") + " " + fullDate(r.validTo),
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <small>
          {t(r.tds.why)} · {t("Setting: to be confirmed by the tax adviser")}
        </small>
        {r.fields.gstStatus && r.fields.gstStatus !== "REGISTERED" && (
          <strong>{t(r.gstTreatment)}</strong>
        )}
        {r.comparison && (
          <strong>
            {r.comparison.reference} · {t(r.comparison.word)}
          </strong>
        )}
        {r.reason && (
          <strong>
            {t(r.kind)} · {r.reason}
          </strong>
        )}
        {blacklist && (
          <div className="scrTools">
            <input
              placeholder={t("Blacklist reason")}
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
            <button disabled={!reason.trim()} onClick={requestBlacklist}>
              {t("Submit for approval")}
            </button>
          </div>
        )}
        {error && <div role="alert">{error}</div>}
      </section>
      <DeskTabs>
        {["Details", "Documents", "Changes", "Protocol", "History"].map((x) => (
          <button key={x} aria-pressed={x === tab} onClick={() => choose(x)}>
            {t(x)}
          </button>
        ))}
      </DeskTabs>
      <div className="scrStack">
        {tab === "Details" && <Details f={r.fields} t={t} />}
        {tab === "Documents" && <Documents docs={r.documents} t={t} />}
        {tab === "Changes" && (
          <section className="panel padBox scrSection">
            <h2>{t("Changes")}</h2>
            {!r.history.some((x) => x.before) && t("No changes")}
            {r.history
              .filter((x) => x.before)
              .map((h) => (
                <div key={h.id}>
                  <strong>
                    {t(h.kind)} · {t(subcontractorStates[h.state])} ·{" "}
                    {fullDate(h.at)} {h.reason}
                  </strong>
                  {Object.keys({ ...h.before, ...h.after })
                    .filter(
                      (k) =>
                        JSON.stringify(h.before[k]) !==
                        JSON.stringify(h.after[k]),
                    )
                    .map((k) => {
                      const title =
                        Object.values(columns).find((o) => o[k])?.[k] ||
                        roles[k] ||
                        lists[k] ||
                        k;
                      const display = (value) =>
                        value && typeof value === "object"
                          ? Object.entries(value)
                              .map(([key, v]) =>
                                typeof v === "object"
                                  ? display(v)
                                  : key + " " + shown(key, v, t),
                              )
                              .join(" · ")
                          : shown(k, value, t);
                      return (
                        <div className="scrDiff" key={k}>
                          <b>{t(title.replace("*", ""))}</b>
                          <span>
                            {t("Before")} · {display(h.before[k])}
                          </span>
                          <span>
                            {t("After")} · {display(h.after[k])}
                          </span>
                        </div>
                      );
                    })}
                </div>
              ))}
          </section>
        )}
        {tab === "History" && (
          <section className="panel padBox scrSection">
            {r.history.map((h) => (
              <div className="scrBetween" key={h.id}>
                <strong>
                  {t(h.kind)} · {t(subcontractorStates[h.state])}
                </strong>
                {h.by} · {fullDate(h.at)}
              </div>
            ))}
            {r.protocol?.history.map((h, i) => (
              <div key={i}>
                {t("Cycle")} {h.cycle} · {h.by} · {t(h.action)} ·{" "}
                {fullDate(h.at)} {h.remark}
              </div>
            ))}
          </section>
        )}
        {tab === "Protocol" &&
          (r.protocol ? (
            <>
              {review ? (
                <>
                  <h2>
                    {t(step.label)} · {t("Check proposed details")}
                  </h2>
                  {step.code === "FIN" && (
                    <b>
                      {t("TDS")} {pct(r.proposedTds.rateBp)} · {t(r.proposedTds.why)}
                    </b>
                  )}
                  <Details
                    f={r.proposed}
                    t={t}
                    only={
                      r.kind === "CHANGE" && r.protocol.steps.length === 1
                        ? layout.flat()
                        : review[0]
                    }
                  />
                  {review[1].length > 0 && (
                    <Documents
                      docs={r.proposedDocuments.filter((d) =>
                        review[1].includes(d.type),
                      )}
                      t={t}
                    />
                  )}
                </>
              ) : null}
              {r.protocol.steps.at(-1)?.state === "SKIPPED" && (
                <small>
                  {t("Director")} · {t("Skipped")} · {t("Class")}{" "}
                  {r.proposed.class}
                </small>
              )}
              <ApprovalProtocol
                {...r.request}
                language={actor.language}
                onChange={refresh}
                summary={r.reference + " · " + r.proposed.name}
              />
            </>
          ) : (
            <p>{t("No approval requested")}</p>
          ))}
      </div>
    </>
  );
}
