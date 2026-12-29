import { useState } from "react";
import { BookOpenText, Plus } from "lucide-react";
import {
  itemGroups,
  libraryType,
  percent,
  termCategories,
  termOrderTypes,
  termsPath,
} from "../../../shared/orderTerms";
import { day } from "../../../shared/words/format";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Compare } from "./TermSheets";
import { VersionForm } from "./VersionForm";
import { procText } from "./words";
import "../fin/finance.css";
import "./proc.css";
import "./terms.css";
const root = termsPath.slice(1),
  tabs = { clauses: "Clauses", templates: "Templates", versions: "Versions" };
export default function TermsLibrary(props) {
  const { actor, route, go, scope } = props,
    t = procText(actor.language),
    tab = Object.hasOwn(tabs, route.tab ?? "") ? route.tab : "clauses",
    [version, bump] = useState(0),
    phone = usePhone();
  const clauses = useServerData(
    true,
    root + "/clauses",
    "",
    undefined,
    "all:" + version,
    true,
  );
  const open = (id = "", next = tab) =>
      go(termsPath, "All", id, scope, { tab: next }),
    { data, error } = clauses;
  if (route.id === "new" && data?.canEdit)
    return (
      <VersionForm
        {...{ t }}
        library={data}
        replaces={route.q}
        close={() => open("", "versions")}
        saved={(id) => {
          bump((n) => n + 1);
          open(id, "versions");
        }}
      />
    );
  const make = data?.canEdit &&
    (!data.open || data.open.state === "RETURNED") && (
      <button type="button" className="primary" onClick={() => open("new")}>
        <Plus size={16} aria-hidden="true" />
        {t("New version")}
      </button>
    );
  return (
    <div className="finMaster procPage termsPage">
      <PageHeader
        t={t}
        title={t("Terms and conditions library")}
        glyph={<BookOpenText size={20} aria-hidden="true" />}
        parent={t("Procurement")}
        back={() =>
          route.id ? open("", "versions") : go("/proc", "All", "", scope)
        }
        primary={!phone && make}
      />
      <DeskTabs label={t("Terms and conditions library")}>
        {Object.entries(tabs).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            className={tab === key ? "active" : ""}
            onClick={() => open("", key)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {error && <ApiState error={error} t={t} />}
      {!data && !error && (
        <p role="status" className="panel padBox">
          {t("Loading")}
        </p>
      )}
      {data && tab !== "versions" && (
        <p className="termsBand" data-tone="info">
          <span>
            {t("Library version")} <b>{data.libraryNo}</b> ·{" "}
            {t(
              "Examples: review them with the company's legal adviser before use",
            )}
            {data.open && (
              <>
                {" · "}
                <button
                  type="button"
                  className="finLink"
                  onClick={() => open(data.open.id, "versions")}
                >
                  {t("Version")} {data.open.libraryNo}:{" "}
                  {t(
                    data.open.state === "RETURNED"
                      ? "Sent back"
                      : "Waiting for approval",
                  )}
                </button>
              </>
            )}
          </span>
        </p>
      )}
      {data && tab === "clauses" && <Clauses {...{ data, phone, t }} />}
      {tab === "templates" && <Templates {...{ version, t }} />}
      {tab === "versions" &&
        (route.id ? (
          <Version
            key={route.id}
            id={route.id}
            language={actor.language}
            again={() =>
              go(termsPath, "All", "new", scope, {
                tab: "versions",
                q: route.id,
              })
            }
            changed={() => bump((n) => n + 1)}
            t={t}
          />
        ) : (
          <Versions
            {...{ version, t }}
            language={actor.language}
            open={(id) => open(id, "versions")}
          />
        ))}
      {phone && make && !route.id && (
        <PhoneActionBar t={t}>{make}</PhoneActionBar>
      )}
    </div>
  );
}
const kinds = (list, t) =>
  list.length === Object.keys(termOrderTypes).length
    ? t("All orders")
    : list.map((k) => t(termOrderTypes[k])).join(", ");
function Clauses({ data, phone, t }) {
  const [category, choose] = useState("PAYMENT"),
    [typed, find] = useState(""),
    [shown, show] = useState(null),
    q = typed.trim().toLowerCase(),
    rows = data.rows.filter((r) =>
      q
        ? [r.code, r.title, r.text].join(" ").toLowerCase().includes(q)
        : r.category === category,
    );
  return (
    <>
      <div className="termsFind">
        <label>
          {t("Search the library")}
          <input
            type="search"
            value={typed}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        {phone && !q && (
          <label>
            {t("Category")}
            <select value={category} onChange={(e) => choose(e.target.value)}>
              {data.counts.map((c) => (
                <option key={c.category} value={c.category}>
                  {t(c.title)} · {c.count}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="termsShelf">
        {!phone && (
          <nav className="termsCard" aria-label={t("Categories")}>
            <h2>{t("Categories")}</h2>
            <ul>
              {data.counts.map((c) => (
                <li key={c.category}>
                  <button
                    type="button"
                    aria-current={!q && category === c.category}
                    onClick={() => {
                      find("");
                      choose(c.category);
                    }}
                  >
                    <span>{t(c.title)}</span>
                    <b>{c.count}</b>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <section className="termsCard">
          <h2>
            {t("Clauses")} · {q ? typed.trim() : t(termCategories[category])}
          </h2>
          {rows.length ? (
            <table className="termsTable">
              <thead>
                <tr>
                  <th>{t("Code")}</th>
                  <th>{t("Title")}</th>
                  <th>{t("Mandatory")}</th>
                  <th>{t("Applies to")}</th>
                  <th className="num">{t("Version")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => show(r)}>
                    <td>{r.code}</td>
                    <td>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          show(r);
                        }}
                      >
                        {r.title}
                      </button>
                    </td>
                    <td>
                      {r.mandatory ? (
                        <span className="status Waiting">{t("Mandatory")}</span>
                      ) : (
                        <span className="termsQuiet">{t("Optional")}</span>
                      )}
                    </td>
                    <td>{kinds(r.appliesTo, t)}</td>
                    <td className="num">{r.revision}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="termsEmpty">{t("No clause fits")}</p>
          )}
        </section>
      </div>
      {shown && (
        <Overlay title={t("Clause")} close={() => show(null)} t={t}>
          <div className="termsForm">
            <p>
              <b>
                {shown.code} · {shown.title}
              </b>
              <small>
                {t(shown.categoryTitle)} · {t("Version")} {shown.revision} ·{" "}
                {kinds(shown.appliesTo, t)}
                {shown.mandatory && " · " + t("Mandatory")}
              </small>
            </p>
            <p className="termsWords">{shown.text}</p>
            {shown.textTe && (
              <p className="termsWords" lang="te">
                {shown.textTe}
              </p>
            )}
          </div>
        </Overlay>
      )}
    </>
  );
}
function Templates({ version, t }) {
  const { data, error } = useServerData(
    true,
    root + "/templates",
    "",
    undefined,
    String(version),
    true,
  );
  if (!data)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  if (!data.rows.length)
    return <p className="panel padBox">{t("No templates yet")}</p>;
  const values = (r) =>
    [
      r.ldWeekBp !== null &&
        t("Late delivery") + " " + percent(r.ldWeekBp) + " % " + t("a week"),
      r.ldCapBp !== null && t("at most") + " " + percent(r.ldCapBp) + " %",
      r.warrantyMonths !== null &&
        t("Warranty") + " " + r.warrantyMonths + " " + t("months"),
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <div className="termsTemplates">
      {data.rows.map((r) => (
        <div className="termsCard" key={r.id}>
          <DeskSection
            icon={BookOpenText}
            title={t(r.name)}
            count={r.clauses.length}
            initial={false}
            summary={t(termOrderTypes[r.orderType])}
          >
            <p className="termsNote">
              {t(itemGroups[r.itemGroup])} ·{" "}
              {r.projectId
                ? (data.projects.find((p) => p.code === r.projectId)?.name ??
                  r.projectId)
                : t("Whole company")}{" "}
              · {t("Version")} {r.revision}
              {values(r) && <small>{values(r)}</small>}
            </p>
            <ol className="termsOrder">
              {r.clauses.map((c) => (
                <li key={c.code}>
                  <span>
                    {c.title} <small>{c.code}</small>
                  </span>
                  <small>
                    {t(c.mandatory ? "Mandatory" : c.on ? "On" : "Off")}
                  </small>
                </li>
              ))}
            </ol>
          </DeskSection>
        </div>
      ))}
    </div>
  );
}
const tone = {
  APPROVED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
  WITHDRAWN: "Late",
};
function Versions({ version, language, open, t }) {
  const { data, error } = useServerData(
    true,
    root + "/versions",
    "",
    undefined,
    String(version),
    true,
  );
  if (!data)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  return (
    <section className="termsCard">
      {!data.rows.length && (
        <p className="termsEmpty">{t("No versions yet")}</p>
      )}
      <ul className="termsVersions">
        {data.rows.map((v) => (
          <li key={v.id}>
            <button type="button" onClick={() => open(v.id)}>
              <span>
                <b>
                  {t("Version")} {v.libraryNo}
                </b>
                <small>{v.reason}</small>
                <small>
                  {v.madeBy} · {day(v.madeOn, language)} · {v.clauses}{" "}
                  {t("clauses")} · {v.templates} {t("templates")}
                </small>
              </span>
              <span className={"status " + tone[v.state]}>{t(v.label)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
const changed = { NEW: "New", CHANGED: "Changed", RETIRED: "Retired" };
// One version: what it changes, before and after, and who approves it.
function Version({ id, language, again, changed: told, t }) {
  const [n, bump] = useState(0),
    { data: v, error } = useServerData(
      true,
      root + "/versions/" + id,
      "",
      undefined,
      String(n),
      true,
    );
  if (!v)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  const codes = (x) => new Set((x?.clauses ?? []).map((c) => c.code));
  return (
    <div className="termsColumns">
      <div>
        <div className="termsCard">
          <div className="termsPair">
            <span>
              {t("Version")} {v.libraryNo}
            </span>
            <span className={"status " + tone[v.state]}>{t(v.label)}</span>
          </div>
          <p className="termsNote">{v.reason}</p>
          <p className="termsNote">
            {v.madeBy} · {day(v.madeOn, language)}
            {v.approvedOn &&
              " · " + t("Approved") + " " + day(v.approvedOn, language)}
          </p>
          {v.canReplace && (
            <div className="termsPadded">
              <button type="button" className="primary" onClick={again}>
                {t("Change and send again")}
              </button>
            </div>
          )}
        </div>
        {v.clauses.length > 0 && (
          <div className="termsCard">
            <DeskSection
              icon={BookOpenText}
              title={t("Clauses")}
              count={v.clauses.length}
            >
              {v.clauses.map((c) => {
                const { code, title } = c.after ?? c.before;
                return (
                  <div className="termsItem" key={code}>
                    <p>
                      <b>
                        {code} · {title}
                      </b>
                      <span className="status">{t(changed[c.kind])}</span>
                    </p>
                    <Compare
                      standard={
                        c.before
                          ? c.before.text
                          : t("Not in the library")
                      }
                      text={c.after ? c.after.text : t("Retired")}
                      labels={["Before", "After"]}
                      t={t}
                    />
                  </div>
                );
              })}
            </DeskSection>
          </div>
        )}
        {v.templates.length > 0 && (
          <div className="termsCard">
            <DeskSection
              icon={BookOpenText}
              title={t("Templates")}
              count={v.templates.length}
            >
              {v.templates.map((x) => {
                const [was, now] = [codes(x.before), codes(x.after)],
                  more = [...now].filter((c) => !was.has(c)),
                  less = [...was].filter((c) => !now.has(c));
                return (
                  <div className="termsItem" key={x.name + x.projectId}>
                    <p>
                      <b>{t(x.name)}</b>
                      <span className="status">{t(changed[x.kind])}</span>
                    </p>
                    <small>
                      {x.after?.clauses.length ?? 0} {t("clauses")}
                      {x.before && more.length > 0 && " · + " + more.join(", ")}
                      {x.after && less.length > 0 && " · − " + less.join(", ")}
                    </small>
                  </div>
                );
              })}
            </DeskSection>
          </div>
        )}
      </div>
      <div>
        <section className="panel padBox">
          <ApprovalProtocol
            docType={libraryType}
            docId={v.id}
            language={language}
            onChange={() => {
              bump((x) => x + 1);
              told();
            }}
            summary={
              <b>
                {t("Version")} {v.libraryNo} · {v.clauses.length}{" "}
                {t("clauses")}
              </b>
            }
          />
        </section>
      </div>
    </div>
  );
}
