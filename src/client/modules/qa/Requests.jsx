// Requests for inspection: the register with its lists and filters, the work of each
// activity with what nobody asked for yet, the period report, and one request.
import { useEffect, useState } from "react";
import { ClipboardCheck, Download, ListChecks, Plus, Printer } from "lucide-react";
import {
  dateBases,
  pointTypes,
  purposes,
  requestLists,
} from "../../../shared/qa";
import { fullDate } from "../../../shared/longDate";
import { todayIST } from "../../../shared/today";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { SiteQueue } from "../site/deskParts";
import { QualityGroup } from "./QaProtocol";
import { RequestPage } from "./RequestPage";
import {
  amount,
  Facts,
  formPath,
  moment,
  purposeNames,
  purposeWords,
  registerPath,
  RequestState,
  shortDay,
  StateWord,
  timeLeft,
} from "./rfiParts";
import { qaText } from "./words";
const api = registerPath.slice(1),
  views = { list: "All RFIs", activities: "Activities", report: "Period report" };
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
export default function Requests({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    [version, bump] = useState(0),
    [view, show] = useState("list"),
    refresh = () => bump((n) => n + 1),
    group = route.q === "group",
    project = scope || "all",
    one = useServerData(!!route.id, api + "/" + route.id, "", undefined, String(version), true),
    raise = hasPath(formPath) && (
      <button
        type="button"
        className={phone ? "primary" : "siteView"}
        onClick={() => go(formPath, "All", "", project)}
      >
        <Plus size={16} aria-hidden="true" />
        {t("Raise RFI")}
      </button>
    );
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage rfiPage">
      <PageHeader
        title={route.id ? (one.data?.reference ?? t("RFI")) : t("Requests for inspection")}
        parent={t(route.id ? "Requests for inspection" : "Quality")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => (route.id ? go(registerPath, "All", "", project) : go("/home", "All", "", scope))}
        primary={!route.id && !phone ? raise || null : null}
      />
      <SiteQueue actor={actor} project={project} />
      {route.id ? (
        one.data ? (
          <RequestPage key={one.data.id} {...{ actor, phone, go, hasPath, refresh, t }} d={one.data} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <>
          <DeskTabs label={t("Requests for inspection")}>
            {Object.entries(views).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={!group && view === k}
                data-view={k}
                onClick={() => {
                  show(k);
                  if (group) go(registerPath, "All", "", project);
                }}
              >
                {t(label)}
              </button>
            ))}
            {project !== "all" && (
              <button type="button" aria-pressed={group} data-view="group" onClick={() => go(registerPath, "All", "", project, { q: "group" })}>
                {t("Quality group")}
              </button>
            )}
          </DeskTabs>
          <div className="siteScroll siteList">
            {group ? (
              <QualityGroup {...{ actor, project, t }} projects={[]} choose={() => {}} />
            ) : view === "list" ? (
              <List {...{ project, go, phone, version, t }} />
            ) : view === "activities" ? (
              <Activities {...{ project, go, hasPath, version, t }} />
            ) : (
              <Period {...{ actor, project, go, t }} />
            )}
          </div>
          {phone && raise && <PhoneActionBar t={t}>{raise}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
// ---------- the list ----------
function List({ project, go, phone, version, t }) {
  const [list, pick] = useState("all"),
    [f, set] = useState({ wbs: "", purpose: "", subcontractorId: "", from: "", to: "" }),
    [search, find] = useState(""),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      true,
      api,
      "",
      {
        projectId: project,
        list,
        ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
        ...(search && { q: search }),
        ...(page > 1 && { page }),
      },
      String(version),
      true,
    ),
    narrow = (k) => (e) => {
      turn(1);
      set({ ...f, [k]: e.target.value });
    },
    open = (r) =>
      r.itemKind === "PLANNED"
        ? go(formPath, "All", "", r.projectId, { q: "point." + r.id })
        : go(registerPath, "All", r.id, r.projectId);
  return (
    <>
      <Toolbar
        t={t}
        filterSheet
        active={Object.values(f).some(Boolean)}
        search={
          <input
            type="search"
            placeholder={t("Search RFIs")}
            aria-label={t("Search RFIs")}
            value={search}
            onChange={(e) => {
              turn(1);
              find(e.target.value);
            }}
          />
        }
        filters={
          <div className="siteForm">
            <label>
              {t("WBS code")}
              <select value={f.wbs} onChange={narrow("wbs")}>
                <option value="">{t("All")}</option>
                {(data?.wbs ?? []).map((w) => (
                  <option key={w.code} value={w.code}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Purpose")}
              <select value={f.purpose} onChange={narrow("purpose")}>
                <option value="">{t("All")}</option>
                {Object.entries(purposes).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Subcontractor")}
              <select value={f.subcontractorId} onChange={narrow("subcontractorId")}>
                <option value="">{t("All")}</option>
                {(data?.subcontractors ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="sitePair">
              <label>
                {t("From")}
                <input type="date" value={f.from} max={f.to || undefined} onChange={narrow("from")} />
              </label>
              <label>
                {t("To")}
                <input type="date" value={f.to} min={f.from || undefined} onChange={narrow("to")} />
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                turn(1);
                set({ wbs: "", purpose: "", subcontractorId: "", from: "", to: "" });
              }}
            >
              {t("Clear")}
            </button>
          </div>
        }
        tabs={
          <DeskTabs label={t("Filters")}>
            {Object.entries(requestLists).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={list === k}
                data-list={k}
                onClick={() => {
                  turn(1);
                  pick(k);
                }}
              >
                {t(label)} {data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && <ApiState error={error} t={t} />}
      {!data ? (
        !error && <p role="status">{t("Loading")}</p>
      ) : (
        <section className="siteCard">
          {!data.rows.length ? (
            <p className="siteNote" role="status">
              {t("No request here")}
            </p>
          ) : phone ? (
            <ul className="siteRows">
              {data.rows.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="workRow sitePick deskRow"
                    data-rfi={r.reference ?? r.title}
                    onClick={() => open(r)}
                  >
                    <span>
                      <small>
                        {[r.reference ?? t("Planned"), r.purpose && t(purposeNames[r.purpose]), shortDay(r.issuedOn ?? r.plannedOn)]
                          .filter((v) => v && v !== "—")
                          .join(" · ")}
                      </small>
                      <b>{r.title}</b>
                      <small>
                        {[r.location, r.waitingWith?.join(", "), timeLeft(r.minutesPast, t)].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <RequestState row={r} t={t} brief />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Table {...{ data, open, t }} />
          )}
          {data.total > data.size && (
            <div className="siteActs">
              <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                {t("Previous")}
              </button>
              <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
// Two lines a row, so that a desk holds the day at a glance.
const Table = ({ data, open, t }) => (
  <div className="rfiTable">
    <table>
      <thead>
        <tr>
          {["RFI", "Work and place", "Drawing", "Point", "RFI raised", "Asked for", "With", "State"].map((h) => (
            <th key={h}>{t(h)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={r.id} data-rfi={r.reference ?? r.title} data-late={r.late || undefined}>
            <th scope="row">
              <button type="button" className="rfiOpen" onClick={() => open(r)}>
                {r.reference ?? t(r.itemKind === "PLANNED" ? "Planned" : "Draft")}
              </button>
              {r.reinspectionOf && <small className="rfiLine">← {r.reinspectionOf}</small>}
            </th>
            <td>
              {r.title}
              <small>
                {[r.location, r.elements?.map((e) => e.element).join(", "), r.subcontractor].filter(Boolean).join(" · ")}
              </small>
            </td>
            <td className="rfiLine">
              {r.drawings?.[0] ?? "—"}
              {r.drawings?.length > 1 && <small>+ {r.drawings.length - 1}</small>}
            </td>
            <td>
              {t(pointTypes[r.pointType])}
              {r.purpose && <small>{t(purposeNames[r.purpose])}</small>}
            </td>
            <td>
              {r.raisedBy ?? "—"}
              {r.issuedAt && <small className="rfiLine">{moment(r.issuedAt)}</small>}
            </td>
            <td>
              <span className="rfiLine">{moment(r.requestedFor) ?? shortDay(r.plannedOn)}</span>
              {r.minutesPast !== null && r.minutesPast !== undefined && <small>{timeLeft(r.minutesPast, t)}</small>}
            </td>
            <td>{r.waitingWith?.join(", ") || "—"}</td>
            <td className="rfiLine">
              <RequestState row={r} t={t} brief />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
// ---------- the work of each activity ----------
const stateWords = {
  CLEARED: "Cleared",
  OPEN: "Waiting for inspection",
  REJECTED: "Rejected",
  FREE: "Not asked yet",
};
function Activities({ project, go, hasPath, version, t }) {
  const { data, error } = useServerData(true, api + "/activities", "", { projectId: project }, String(version), true);
  if (!data) return <Wait error={error} t={t} />;
  if (!data.rows.length)
    return (
      <p className="siteCard siteNote" role="status">
        {t("No approved ITP has planned points yet")}
      </p>
    );
  return data.rows.map((r, n) => (
    <section className="siteCard" key={r.key} data-activity={r.location}>
      <DeskSection
        title={r.location}
        icon={ListChecks}
        count={r.cleared + " / " + r.required}
        initial={n === 0}
      >
        <p className="siteNote">
          {[r.projectId, r.wbsCode, r.wbsName, r.activity?.title].filter(Boolean).join(" · ")}
        </p>
        <p className="rfiCounts">
          {[
            ["Cleared", r.cleared],
            ["Waiting", r.waiting],
            ["Being inspected", r.inspecting],
            ["Rejected", r.rejected],
            ["Overdue", r.overdue],
            ["Not asked yet", r.unasked],
          ]
            .filter(([, v]) => v)
            .map(([label, v]) => (
              <span key={label} data-count={label}>
                {t(label)} <b>{v}</b>
              </span>
            ))}
        </p>
        <ul className="siteRows">
          {r.points.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="workRow sitePick deskRow"
                disabled={!p.request && !(p.state === "FREE" && hasPath(formPath))}
                onClick={() =>
                  p.request && p.state !== "FREE"
                    ? go(registerPath, "All", p.request.id, r.projectId)
                    : go(formPath, "All", "", r.projectId, { q: "point." + p.id })
                }
              >
                <span>
                  <b>{p.title}</b>
                  <small>
                    {[purposeWords(p, t), p.request?.reference, p.plannedOn && shortDay(p.plannedOn)].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <StateWord state={p.state} word={p.partial ? "Partly cleared" : stateWords[p.state]} t={t} />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  ));
}
// ---------- the period report ----------
const report = "qa/reports/rfi-register";
const lineWords = { OPEN: "Waiting", CLEARED: "Cleared", REJECTED: "Rejected", RETAKEN: "Asked again" };
function Period({ actor, project, go, t }) {
  const today = todayIST(),
    [f, set] = useState({ from: today.slice(0, 8) + "01", to: today, basis: "ISSUED", purpose: "", wbs: "" }),
    [asked, ask] = useState(null),
    [paper, print] = useState(false),
    [busy, lock] = useState(false),
    [failed, fail] = useState(""),
    lists = useServerData(true, api, "", { projectId: project, size: 1 }, "", true).data,
    { data, error } = useServerData(!!asked, report, "", asked ?? {}, "", false),
    put = (k) => (e) => {
      ask(null);
      set({ ...f, [k]: e.target.value });
    },
    name = "rfi-register-" + f.from + "-" + f.to;
  async function excel() {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile(report, { ...asked, format: "xlsx" });
      saveBlob(blob, name + ".xlsx");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (lists && !lists.canReport)
    return (
      <p className="siteCard siteNote" role="status">
        {t("The period report is for the people who may see the quality reports")}
      </p>
    );
  return (
    <>
      <section className="siteCard">
        <form
          className="siteForm rfiPeriod"
          onSubmit={(e) => {
            e.preventDefault();
            ask({
              projectId: project,
              ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
            });
          }}
        >
          <label>
            {t("From")}
            <input type="date" required value={f.from} max={f.to} onChange={put("from")} />
          </label>
          <label>
            {t("To")}
            <input type="date" required value={f.to} min={f.from} onChange={put("to")} />
          </label>
          <label>
            {t("Date that counts")}
            <select value={f.basis} onChange={put("basis")}>
              {Object.entries(dateBases).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Purpose")}
            <select value={f.purpose} onChange={put("purpose")}>
              <option value="">{t("All")}</option>
              {Object.entries(purposes).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("WBS code")}
            <select value={f.wbs} onChange={put("wbs")}>
              <option value="">{t("All")}</option>
              {(lists?.wbs ?? []).map((w) => (
                <option key={w.code} value={w.code}>
                  {w.code} · {w.name}
                </option>
              ))}
            </select>
          </label>
          <button className="primary">{t("Generate")}</button>
        </form>
      </section>
      {asked && !data && <Wait error={error} t={t} />}
      {data && (
        <>
          <section className="siteCard" data-report={data.basis}>
            <DeskSection
              title={t("Period report")}
              icon={ClipboardCheck}
            >
              <Facts
                rows={[
                  [t("Period"), fullDate(data.from) + " – " + fullDate(data.to)],
                  [t("Date that counts"), t(dateBases[data.basis]) + " · IST"],
                  [t("Requests"), data.totals.requests],
                  [t("Elements"), data.totals.elements || null],
                  [t("Approved"), data.totals.approved],
                  [t("Rejected"), data.totals.rejected],
                  [t("Waiting"), data.totals.waiting],
                  ...data.totals.quantities.map((q) => [
                    q.material,
                    <span key="q" data-once={q.unit}>
                      {amount(q.milli)} {q.unit}
                    </span>,
                  ]),
                  [t("States at"), moment(data.asOf) + " IST"],
                ]}
              />
              {data.openOnes > 0 && (
                <p className="siteNote" role="note" data-open={data.openOnes}>
                  {t("Issued on these days and without such a date yet")}: {data.openOnes}
                </p>
              )}
              {failed && <p role="alert">{t(failed)}</p>}
              <div className="siteButtons">
                <button type="button" onClick={() => print(true)}>
                  <Printer size={16} aria-hidden="true" />
                  {t("PDF")}
                </button>
                <button type="button" disabled={busy} onClick={excel}>
                  <Download size={16} aria-hidden="true" />
                  {t("Excel")}
                </button>
              </div>
            </DeskSection>
          </section>
          {!data.rows.length && (
            <p className="siteCard siteNote" role="status">
              {t("No request in this period")}
            </p>
          )}
          {data.activities.map((a) => (
            <Group key={a.key} {...{ a, go, t }} rows={data.rows.filter((r) => sameWork(r, a))} />
          ))}
          {paper && (
            <PrintSheet
              path={report}
              fileName={name + ".pdf"}
              extra={{ ...asked, format: "pdf" }}
              plain
              t={t}
              language={actor.language}
              close={() => print(false)}
            />
          )}
        </>
      )}
    </>
  );
}
const sameWork = (r, a) =>
  r.projectId === a.projectId &&
  r.wbsCode === a.wbsCode &&
  r.location === a.location &&
  (r.activity?.id ?? null) === (a.activity?.id ?? null);
function Group({ a, rows, go, t }) {
  return (
    <section className="siteCard" data-group={a.location}>
      <DeskSection title={a.location} icon={ListChecks} count={a.requests}>
        <p className="siteNote">
          {[a.projectId, a.wbsCode, a.activity?.title].filter(Boolean).join(" · ")}
        </p>
        {a.quantities.length > 0 && (
          <Facts
            rows={a.quantities.map((q) => [
              [q.purpose && t(purposes[q.purpose]), q.material].filter(Boolean).join(" · "),
              t("Cleared") + " " + amount(q.clearedMilli) + " / " + amount(q.milli) + " " + q.unit,
            ])}
          />
        )}
        <ul className="siteRows">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="workRow sitePick deskRow"
                data-rfi={r.reference}
                onClick={() => go(registerPath, "All", r.id, r.projectId)}
              >
                <span>
                  <small>
                    {[r.reference, fullDate(r.issuedOn), r.reinspectionOf && t("Re-inspection of") + " " + r.reinspectionOf]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <b>{r.title}</b>
                  <small>
                    {[
                      purposeWords(r, t),
                      r.elements.map((e) => e.element + " " + t(lineWords[e.state])).join(", "),
                      r.finalizedAt && t("Finalized") + " " + moment(r.finalizedAt) + " IST",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <RequestState row={r} t={t} brief />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
