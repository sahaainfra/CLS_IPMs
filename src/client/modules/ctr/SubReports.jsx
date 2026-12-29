import { useState } from "react";
import {
  ChevronRight,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  SlidersHorizontal,
} from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import { subHomePath } from "../../../shared/subcontracts";
import { subReportGroups } from "../../../shared/subReports";
import { statementKinds, statementsPath } from "../../../shared/subStatements";
import { todayIST } from "../../../shared/today";
import { say as word } from "../../../shared/words/say";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Failed, spoken } from "./closingParts";
import "./measurements.css";
import "./debitNotes.css";
import "./closing.css";
import "./statements.css";
// Every report of Subcontracts. Excel is saved at once. PDF opens its pages
// first, and is saved from there.
export default function SubReports({ actor, go, scope, hasPath }) {
  const t = (key, values = {}) => word(actor.language, key, values),
    phone = usePhone(),
    today = todayIST(),
    [version, refresh] = useState(0),
    [q, set] = useState(() => ({
      projectId: scope || "all",
      subcontractorId: "",
      workOrderId: "",
      from: today.slice(0, 8) + "01",
      to: today,
    })),
    [open, show] = useState(null),
    [busy, lock] = useState(""),
    [failed, fail] = useState(null);
  const { data: d, error } = useServerData(
    true,
    "ctr/sub-reports",
    "",
    {},
    String(version),
    true,
  );
  const change = (more) => {
    fail(null);
    set((x) => ({ ...x, ...more }));
  };
  const title = t("Subcontract reports"),
    wrong = !q.from || !q.to || q.from > q.to,
    fits = (x) =>
      (q.projectId === "all" || x.project === q.projectId) &&
      (!q.subcontractorId || !x.firm || x.firm === q.subcontractorId) &&
      (!q.workOrderId || !x.order || x.order === q.workOrderId);
  const query = (r, more = {}) => ({
    projectId: more.projectId ?? q.projectId,
    ...(r.asks !== "one" && {
      subcontractorId: q.subcontractorId,
      workOrderId: q.workOrderId,
    }),
    ...(r.asks === "period" && { from: q.from, to: q.to }),
    ...(more.id && { id: more.id }),
  });
  const nameOf = (r, format, more = {}) =>
    [
      r.key,
      more.reference ??
        (r.asks === "period" ? q.from + "_" + q.to : today),
    ].join("-") +
    "." +
    format;
  async function excel(r, more) {
    lock(r.key);
    fail(null);
    try {
      const { blob } = await paperFile("ctr/sub-reports/" + r.key, {
        ...query(r, more),
        format: "xlsx",
      });
      saveBlob(blob, nameOf(r, "xlsx", more));
      refresh((n) => n + 1);
    } catch (e) {
      fail({ key: r.key, text: e.message });
    } finally {
      lock("");
    }
  }
  const orders = (d?.orders ?? []).filter(
      (o) =>
        (q.projectId === "all" || o.project === q.projectId) &&
        (!q.subcontractorId || o.firm === q.subcontractorId),
    ),
    firms = (d?.parties ?? []).filter((p) =>
      d.orders.some(
        (o) =>
          o.firm === p.id &&
          (q.projectId === "all" || o.project === q.projectId),
      ),
    );
  return (
    <div className="jmsPage jmsStack notePage stmPage repPage">
      <PageHeader
        title={title}
        t={t}
        glyph={<FileBarChart />}
        back={() =>
          hasPath(subHomePath) ? go(subHomePath, "All", "", scope) : go("/home")
        }
      />
      {!d && !error && <p role="status">{t("Loading…")}</p>}
      <Failed t={t} words={error?.message} />
      {d && (
        <>
          <section className="noteCard">
            <DeskSection
              title={t("What to show")}
              icon={SlidersHorizontal}
              summary={
                phone ? null : fullDate(q.from) + " – " + fullDate(q.to)
              }
            >
              <div className="stmAsk">
                {(!scope || scope === "all") && d.projects.length > 1 && (
                  <label>
                    {t("Project")}
                    <select
                      name="project"
                      value={q.projectId}
                      onChange={(e) =>
                        change({
                          projectId: e.target.value,
                          subcontractorId: "",
                          workOrderId: "",
                        })
                      }
                    >
                      <option value="all">{t("All projects")}</option>
                      {d.projects.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {t("Subcontractor")}
                  <select
                    name="firm"
                    value={q.subcontractorId}
                    onChange={(e) =>
                      change({
                        subcontractorId: e.target.value,
                        workOrderId: "",
                      })
                    }
                  >
                    <option value="">{t("All subcontractors")}</option>
                    {firms.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Work order")}
                  <select
                    name="order"
                    value={q.workOrderId}
                    onChange={(e) => change({ workOrderId: e.target.value })}
                  >
                    <option value="">{t("All work orders")}</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference}
                      </option>
                    ))}
                  </select>
                </label>
                {["from", "to"].map((k) => (
                  <label key={k}>
                    {t(k === "from" ? "From" : "To")}
                    <input
                      type="date"
                      max={today}
                      value={q[k]}
                      onChange={(e) => change({ [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <p
                className="noteWords muted"
                role={wrong ? "alert" : undefined}
              >
                {t(
                  wrong
                    ? "Check the period"
                    : "The period is for the reports marked with Period",
                )}
              </p>
            </DeskSection>
          </section>
          <div className="repGroups">
            {subReportGroups.map((group) => {
              const rows = d.reports.filter((r) => r.group === group);
              return (
                rows.length > 0 && (
                  <section
                    className="noteCard"
                    key={group}
                    aria-label={t(group)}
                  >
                    <DeskSection
                      title={t(group)}
                      icon={FileText}
                      count={rows.length}
                    >
                      <ul className="repList">
                        {rows.map((r) => (
                          <Report
                            key={r.key + q.projectId + q.workOrderId}
                            {...{ r, t, excel }}
                            papers={(d.papers[r.key] ?? []).filter(fits)}
                            projects={d.projects.filter(
                              (p) =>
                                q.projectId === "all" ||
                                p.code === q.projectId,
                            )}
                            pdf={(row, more) => show({ r: row, more })}
                            disabled={
                              !!busy || (wrong && r.asks === "period")
                            }
                            waiting={busy === r.key}
                            failed={failed?.key === r.key && failed.text}
                          />
                        ))}
                      </ul>
                    </DeskSection>
                  </section>
                )
              );
            })}
            {d.statements && hasPath(statementsPath) && (
              <section
                className="noteCard"
                aria-label={t("Subcontractor statements")}
              >
                <DeskSection
                  title={t("Subcontractor statements")}
                  icon={FileText}
                  count={statementKinds.length}
                >
                  <div className="repLinks">
                    {statementKinds.map(([key, , label]) => (
                      <button
                        key={key}
                        type="button"
                        className="workRow closingItem"
                        onClick={() =>
                          go(statementsPath, "All", "", scope, { kind: key })
                        }
                      >
                        <span>
                          <b>{t(label)}</b>
                        </span>
                        <ChevronRight size={18} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </DeskSection>
              </section>
            )}
          </div>
        </>
      )}
      {open && (
        <PrintSheet
          path={"ctr/sub-reports/" + open.r.key}
          fileName={nameOf(open.r, "pdf", open.more)}
          extra={{ ...query(open.r, open.more), format: "pdf" }}
          plain={open.r.asks !== "one"}
          t={t}
          language={actor.language}
          close={() => {
            show(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
// One report: what it is, what it asks, its last download and its two files.
function Report({
  r,
  t,
  papers,
  projects,
  excel,
  pdf,
  disabled,
  waiting,
  failed,
}) {
  const [chosen, choose] = useState(""),
    name = t(r.title),
    one = r.asks === "one",
    each = r.asks === "project" && projects.length > 1,
    paper = one && papers.find((p) => p.id === chosen),
    more = one
      ? { id: chosen, reference: paper?.reference }
      : r.asks === "project"
        ? { projectId: each ? chosen : projects[0]?.code }
        : {},
    stop = disabled || (one && !paper) || (each && !chosen);
  return (
    <li data-report={r.key}>
      <div>
        <b>{name}</b>
        <small>
          {t(r.about)}
          {r.asks === "period" && " · " + t("Period")}
        </small>
        {(one || each) && (
          <select
            aria-label={name}
            value={chosen}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">
              {t(one ? "Choose the number" : "Choose a project")}
            </option>
            {one
              ? papers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference}
                  </option>
                ))
              : projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
          </select>
        )}
        <small className="repLast">
          {r.last
            ? t("Last download") +
              ": " +
              r.last.name +
              " · " +
              fullDate(r.last.at)
            : t("Not downloaded yet")}
        </small>
        {waiting && <small role="status">{t("Preparing files…")}</small>}
        {failed && (
          <small role="alert" className="noteError">
            {spoken(t, failed)}
          </small>
        )}
      </div>
      <span className="repFiles">
        <button
          type="button"
          disabled={stop}
          aria-label={"Excel · " + name}
          onClick={() => excel(r, more)}
        >
          <FileSpreadsheet size={16} aria-hidden="true" />
          {t("Excel")}
        </button>
        <button
          type="button"
          disabled={stop}
          aria-label={"PDF · " + name}
          onClick={() => pdf(r, more)}
        >
          <FileText size={16} aria-hidden="true" />
          {t("PDF")}
        </button>
      </span>
    </li>
  );
}
