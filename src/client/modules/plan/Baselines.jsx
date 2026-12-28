import { DeskSection } from "../../platform/workdesk/DeskParts";
import { CalendarDays as SectionCalendarDays } from "lucide-react";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePlanText } from "./text";
import { useState, useRef, useEffect } from "react";
import { RevisionBanner } from "../../platform/revision/RevisionBanner";
import { openRevision, revLabel } from "../../platform/revision/labels";
import { useServerData } from "../../platform/shell/useNavigation";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { PhotoField } from "../../platform/forms/capture";
import { uploadFile } from "../../platform/files/upload";
import { cash } from "../../../shared/rupees";
import { day as formatDay } from "./home/homeConfig";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { Report } from "../updates/Dashboard";
import { Pending } from "../bud/common";
const day = (d) => formatDay(d).replace(" Sept ", " Sep ");
const dateText = (d) => (d ? day(d) : "—");
const move = (r) =>
  r.delta
    ? Math.abs(r.delta) +
      (Math.abs(r.delta) === 1 ? " day " : " days ") +
      r.word
    : r.word;
const money = (v) => (v == null ? "—" : cash(v));
const kinds = [
  ["EOT", "Time extension (EOT)"],
  ["RESEQUENCE", "Re-sequencing"],
  ["SCOPE", "Scope change"],
  ["OTHER", "Other"],
];
export function PlanBanner({ g, go, t }) {
  return (
    <RevisionBanner planning t={t} {...g.banner} edition={g.edition}>
      <button onClick={() => go("/plan/baselines", "All", "", g.project)}>
        {t("Revision history")}
      </button>
    </RevisionBanner>
  );
}
export function Finance({ p, t, project, go, reference }) {
  if (!p) return null;
  return (
    <>
      <Impact p={{ ...p, revisionType: "EOT" }} t={t} />
      {p.needsRevision && (
        <div className="panel padBox stack">
          <b>{t("Needs a budget revision")}</b>
          <button
            onClick={() =>
              go("/bud/budget", "All", p.budgetId, project, {
                q: ["OTHER", "Time extension", reference].join("~"),
              })
            }
          >
            {t("Start a budget revision")}
          </button>
        </div>
      )}
    </>
  );
}
function Impact({ p, t }) {
  if (!["EOT", "SCOPE"].includes(p.revisionType)) return null;
  return (
    <section className="revImpact">
      <strong>{t("Financial impact")}</strong>
      <div className="revFigures">
        <div>
          <small>
            {t(p.exposedPaise != null ? "LD exposed" : "LD saved")}
            {p.savedDays != null && " · " + t(p.savedDays + " days")}
          </small>
          <b>{money(p.exposedPaise ?? p.savedPaise)}</b>
        </div>
        <div>
          <small>
            {t("Site overheads")}
            {p.budgetRef && " · " + p.budgetRef}
          </small>
          <b>{money(p.overheadPaise)}</b>
        </div>
      </div>
      {p.payments?.map((r) => (
        <div key={r.code}>
          <strong>
            {r.code}
            {r.amountPaise == null ? "" : " · " + money(r.amountPaise)}
          </strong>{" "}
          {t("moves from")} {day(r.oldDate)} {t("to")} {day(r.newDate)}
        </div>
      ))}
    </section>
  );
}
function Edit({ g, actor, t, run, busy, message, close, notice }) {
  const existing = g.rows.find((r) => r.id === g.editId),
    p = existing?.payload;
  const [kind, choose] = useState(
    p?.revisionType || (g.banner.live ? "EOT" : "ORIGINAL"),
  );
  const [effect, preview] = useState(null),
    [attachment, receive] = useState(null),
    [sending, send] = useState(false);
  const effectPanel = useRef(null);
  useEffect(() => {
    if (effect) effectPanel.current?.scrollIntoView({ block: "start" });
  }, [effect]);
  const options = g.banner.live ? kinds : [["ORIGINAL", "Original"]];
  async function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget)),
      milestoneDates = {};
    for (const m of g.milestones)
      if (values[m.code]) milestoneDates[m.code] = values[m.code];
    const body = {
      scheduleId: g.activeSchedule,
      revisionType: kind,
      reason: values.reason,
      reference: values.reference,
      summary: values.summary,
      finish: values.finish,
      milestoneDates,
      ...(existing ? { id: existing.id, version: existing.version } : {}),
    };
    if (!effect) {
      preview(await run("baselines/preview", body));
      return;
    }
    const result = await run(existing ? "baselines/amend" : "baselines", body);
    if (!result) return;
    if (attachment) {
      send(true);
      try {
        await uploadFile(
          actor,
          {
            ...attachment,
            facts: {
              ...attachment.facts,
              entityType: "plan_documents",
              entityId: result.id,
            },
          },
          "PROOF",
          String(body.reference),
        );
      } catch (err) {
        notice(
          err.status
            ? "Draft saved. Check the proof and attach it again."
            : "Draft saved. Proof waiting to sync.",
        );
      }
    }
    close();
  }
  return (
    <Sheet
      label={
        existing
          ? t("Continue") + " " + t(revLabel(existing))
          : t("Revise baseline")
      }
      busy={busy || sending}
      close={close}
    >
      <form
        className="revEdit"
        onSubmit={submit}
        onChange={() => preview(null)}
      >
        <b>{t("Revision kind")}</b>
        <DeskTabs>
          {options.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={kind === key}
              onClick={() => {
                choose(key);
                preview(null);
              }}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        <label>
          {t("Reason")} *
          <textarea
            required
            name="reason"
            rows={2}
            maxLength={200}
            defaultValue={existing?.title}
          />
        </label>
        <label>
          {t("Letter or delay reference")} *
          <input
            required
            name="reference"
            maxLength={200}
            defaultValue={p?.reference}
          />
        </label>
        <label>
          {t("Change summary")} *
          <input
            required
            name="summary"
            maxLength={200}
            defaultValue={p?.summary}
          />
        </label>
        <label>
          {t("Completion date")} *
          <input
            name="finish"
            type="date"
            required
            defaultValue={existing?.finish_date || g.completion}
          />
        </label>
        <DeskSection title={t("Milestone dates")} icon={SectionCalendarDays} initial={false}>
          {g.milestones
            .filter((m) => !m.completion)
            .map((m) => (
              <label key={m.code}>
                {m.code} · {m.title}
                <input
                  type="date"
                  required
                  name={m.code}
                  defaultValue={p?.milestoneDates?.[m.code] || m.finish}
                />
              </label>
            ))}
        </DeskSection>
        {actor.permissions.includes("core.file.attach") && (
          <div className="proofTools">
            <PhotoField
              gallery
              label={t("Attach proof")}
              receive={receive}
              language={actor.language}
              context={{ projectId: g.project, purpose: "OTHER" }}
            />
            {attachment?.file.name}
          </div>
        )}
        {effect && (
          <div ref={effectPanel} className="stack panel padBox" role="status">
            <strong>
              {t("Completion ·")} {dateText(effect.oldFinish)} →{" "}
              {day(effect.newFinish)}
            </strong>
            <span>
              {effect.counts.added} {t("added ·")} {effect.counts.removed}{" "}
              {t("removed ·")} {effect.counts.changed} {t("changed")}
            </span>
            {effect.milestones.map((m) => (
              <div key={m.activityCode}>
                {m.code} · {dateText(m.oldDate)} → {dateText(m.newDate)} ·{" "}
                {t(move(m))}
              </div>
            ))}
            <Impact t={t} p={{ ...effect, revisionType: kind }} />
          </div>
        )}
        {message && message !== "Saved" && (
          <span role="alert" className="latePlan">
            {t(message)}
          </span>
        )}
        <div className="chips">
          <button type="submit" className="primary" disabled={busy || sending}>
            {effect ? t("Save draft") : t("Preview effect")}
          </button>
          <button type="button" disabled={busy || sending} onClick={close}>
            {t("Close")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
function Compare({ g, t, initial }) {
  const ds = g.rows;
  const [a, left] = useState(initial[0]),
    [b, right] = useState(initial[1]),
    [by, setBy] = useState("milestone"),
    [only, filter] = useState("all");
  const query = { a, b, by, only };
  const { data, error } = useServerData(
    a !== b,
    "plan/baselines/compare",
    g.project,
    query,
    ds.map((d) => d.version).join(),
  );
  const select = (label, value, pick) => (
    <label>
      {label}
      <select value={value} onChange={(e) => pick(e.target.value)}>
        {ds.map((d) => (
          <option key={d.id} value={d.id}>
            {t(revLabel(d))}
            {ds.some((r) => d.id !== r.id && d.baseline_no === r.baseline_no)
              ? " · " + t(d.label)
              : ""}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="stack revCompare">
      <div className="revFigures">
        {select(t("From revision"), a, left)}
        {select(t("To revision"), b, right)}
      </div>
      <div className="chips">
        {["milestone", "activity"].map((k) => (
          <button key={k} aria-pressed={k === by} onClick={() => setBy(k)}>
            {t(k === "activity" ? "Activity" : "Milestone")}
          </button>
        ))}
        <select
          aria-label={t("Filter changes")}
          value={only}
          onChange={(e) => filter(e.target.value)}
        >
          {[
            "all",
            "changed",
            "earlier",
            "later",
            "added",
            "removed",
            "critical",
          ].map((k) => (
            <option key={k} value={k}>
              {t(k[0].toUpperCase() + k.slice(1))} {data?.counts[k]}
            </option>
          ))}
        </select>
      </div>
      {a === b ? (
        <p>{t("Choose two different revisions")}</p>
      ) : !data ? (
        <Pending error={error} retry={() => filter("all")} t={t} />
      ) : (
        <>
          <div className="planHead">
            <strong>
              {t("Completion ·")} {day(data.oldFinish)} → {day(data.newFinish)}
            </strong>
            {data.rows.length ? (
              <DownloadButtons
                t={t}
                report={reportDocument({
                  title: "Baseline Rev " + data.a + " to Rev " + data.b,
                  key: "plan-comparison",
                  chain: "projects",
                  project: g.project,
                  company: { name: "" },
                  user: { name: "" },
                  approved: false,
                  period: day(data.newFinish),
                  filters: by + " · " + only,
                  query: { ...query, versions: data.versions },
                  columns: [
                    { key: "code", label: "Code", width: 18 },
                    {
                      key: "title",
                      label:
                        by === "milestone" ? t("Milestone") : t("Activity"),
                      width: 28,
                    },
                    {
                      key: "oldDate",
                      label: "Rev " + data.a,
                      type: "date",
                      width: 15,
                    },
                    {
                      key: "newDate",
                      label: "Rev " + data.b,
                      type: "date",
                      width: 15,
                    },
                    { key: "delta", label: "Days", width: 10 },
                    { key: "word", label: t("Difference"), width: 14 },
                  ],
                  rows: data.rows,
                  totals: { code: "Rows", title: data.rows.length },
                  notes:
                    "Completion · " +
                    day(data.oldFinish) +
                    " → " +
                    day(data.newFinish),
                })}
              />
            ) : (
              <p>{t("No matching changes")}</p>
            )}
          </div>
          <div className="revGrid panel">
            <div className="revHeading">
              <b>{by === "milestone" ? t("Milestone") : t("Activity")}</b>
              <b>
                {t("Rev")} {data.a}
              </b>
              <b>
                {t("Rev")} {data.b}
              </b>
              <b>{t("Difference")}</b>
            </div>
            {data.rows.map((r) => (
              <article className="revRow" key={r.activityCode}>
                <span>
                  <b>{r.code}</b> · {r.title}
                </span>
                <span>{dateText(r.oldDate)}</span>
                <span>{dateText(r.newDate)}</span>
                <strong
                  className={
                    r.delta < 0 ? "goodPlan" : r.delta > 0 ? "revLater" : ""
                  }
                >
                  {t(move(r))}
                </strong>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export function VarianceExport({ g, only, actor }) {
  const t = usePlanText();
  return (
    <Report
      title={t("Baseline variance")}
      reportKey="plan-variance"
      project={g.project}
      at={day(g.dataDate)}
      lang={actor.language}
      filters={t("Planned and forecast dates") + " · " + only}
      source={{
        query: {
          scheduleId: g.scheduleId,
          baselineId: g.baselineId,
          version: g.version,
          only,
        },
      }}
      rows={g.rows.map((r) => [
        r.code + " · " + r.title,
        dateText(r.planned) +
          " → " +
          (r.flags.removed ? "Removed" : day(r.finish)),
      ])}
    />
  );
}
function DraftEffect({ project, row }) {
  const t = usePlanText();
  const { data } = useServerData(
    true,
    "plan/variance",
    project,
    { previewId: row.id, only: "changed" },
    row.version,
  );
  const result = data?.groups[0];
  if (!result) return null;
  return (
    <div className="revEffect">
      <strong>
        {day(result.oldFinish)} → {day(result.newFinish)}
      </strong>
      <div>
        {result.counts.added} {t("added ·")} {result.counts.removed}{" "}
        {t("removed ·")} {result.counts.changed} {t("changed")}
      </div>
      {result.rows
        .filter((r) => r.flags.milestones)
        .map((r) => (
          <div key={r.code}>
            {r.code} · {dateText(r.oldDate)} → {dateText(r.newDate)} ·{" "}
            {t(move(r))}
          </div>
        ))}
    </div>
  );
}
export function Baselines(props) {
  const { g, actor, t, Protocol, run, busy } = props;
  const [sheet, show] = useState(false),
    [comparison, pick] = useState(null),
    [note, notice] = useState("");
  const live = g.rows.find((d) => d.is_current),
    open = openRevision(g.rows);
  const compare = (d) => {
    const target = d || open || live || g.rows[0];
    const parent =
      target.payload.parentId || g.rows.find((r) => r.id !== target.id)?.id;
    pick([parent, target.id]);
  };
  const review = useRef(null);
  const [reading, focus] = useState(false);
  useEffect(() => {
    if (reading && review.current) {
      review.current.open = true;
      review.current.scrollIntoView({ block: "center" });
      review.current.querySelector("summary").focus({ preventScroll: true });
      focus(false);
    }
  }, [reading]);
  const edit = () => {
    notice("");
    if (open && (!g.editId || open.state === "SUBMITTED")) {
      pick(null);
      focus(true);
    } else show(true);
  };
  return (
    <>
      <RevisionBanner planning t={t} {...g.banner} edition={g.edition}>
        {g.canCreate && g.activeSchedule && (
          <button className="primary" onClick={edit}>
            {open
              ? t("Continue") + " " + t(revLabel(open))
              : t("Revise baseline")}
          </button>
        )}
      </RevisionBanner>
      {note && <div role="status">{t(note)}</div>}
      {sheet && <Edit {...props} close={() => show(false)} notice={notice} />}
      <DeskTabs>
        <button aria-pressed={!comparison} onClick={() => pick(null)}>
          {t("Revision history")}
        </button>
        {g.rows.length > 1 && (
          <button aria-pressed={!!comparison} onClick={() => compare(null)}>
            {t("Compare revisions")}
          </button>
        )}
      </DeskTabs>
      {comparison ? (
        <Compare {...{ g, t }} key={comparison.join()} initial={comparison} />
      ) : (
        <div className="revHistory">
          {g.rows.map((row) => {
            const p = row.payload,
              editable =
                row.id === g.editId &&
                ["DRAFT", "RETURNED"].includes(row.state);
            const action = (name) =>
              run("baselines/" + name, { id: row.id, version: row.version });
            return (
              <article key={row.id} className="panel padBox stack revCard">
                <div className="planHead">
                  <h3>
                    {t(revLabel(row))} · {t(row.kindLabel)}
                    {p.days ? " · " + t(p.days + " days") : ""}
                  </h3>
                  <strong className={row.is_current ? "goodPlan" : "revState"}>
                    {t(row.label)}
                  </strong>
                </div>
                <small>
                  {row.reference} · {day(row.created_at)} · {p.reference}
                </small>
                <p>
                  {row.title}
                  {p.summary !== row.title && " · " + p.summary}
                </p>
                <b>
                  {t("Completion ·")} {day(row.finish_date)}
                </b>
                <div className="revBy">
                  {t("Generated by")} {row.generatedBy}
                  {row.approvedAt &&
                    ["APPROVED", "SUPERSEDED"].includes(row.state) &&
                    " · " +
                      t("Approved by") +
                      " " +
                      row.approvedBy +
                      " " +
                      t("on") +
                      " " +
                      day(row.approvedAt)}
                </div>
                {editable && live && (
                  <DraftEffect project={g.project} row={row} />
                )}
                <Impact p={p} t={t} />
                {p.needsRevision && (
                  <div className="panel padBox stack">
                    <b>{t("Needs a budget revision")}</b>
                    <button
                      onClick={() =>
                        props.go("/bud/budget", "All", p.budgetId, g.project, {
                          q: ["OTHER", "Time extension", p.reference].join("~"),
                        })
                      }
                    >
                      {t("Start a budget revision")}
                    </button>
                  </div>
                )}
                <div className="chips">
                  {editable && (
                    <>
                      <button
                        disabled={busy}
                        className="primary"
                        onClick={() => action("submit")}
                      >
                        {t("Send for approval")}
                      </button>
                      <button disabled={busy} onClick={() => action("cancel")}>
                        {t("Cancel revision")}
                      </button>
                    </>
                  )}
                  {row.maker && g.canCreate && row.protocol?.canWithdraw && (
                    <button disabled={busy} onClick={() => action("withdraw")}>
                      {t("Withdraw")}
                    </button>
                  )}
                  {g.rows.length > 1 && (
                    <button onClick={() => compare(row)}>{t("Compare")}</button>
                  )}
                </div>
                <details ref={row.id === open?.id ? review : null}>
                  <summary>
                    {t("Approvals")} {t("· Files ·")} {t("Print")}
                  </summary>
                  <Protocol {...props} row={row} />
                  <Report
                    title={revLabel(row) + " · " + row.kindLabel}
                    reportKey="plan-baseline"
                    project={g.project}
                    at={day(row.created_at)}
                    lang={actor.language}
                    filters="Completion, reason and reference"
                    source={{
                      query: { id: row.id, version: row.version },
                      ...(["APPROVED", "SUPERSEDED"].includes(row.state)
                        ? { docType: "PLAN_BASELINE", docId: row.id }
                        : {}),
                    }}
                    rows={[
                      [
                        row.reference + " · " + day(row.finish_date),
                        row.title + " · " + p.reference + " · " + row.label,
                      ],
                    ]}
                  />
                  {actor.permissions.includes("core.file.view") && (
                    <RecordFiles
                      actor={actor}
                      projectId={g.project}
                      entityType="plan_documents"
                      entityId={row.id}
                      language={actor.language}
                      canAttach={editable || row.is_current}
                    />
                  )}
                </details>
              </article>
            );
          })}
          {!g.rows.length && <p>{t("No baseline yet")}</p>}
        </div>
      )}
    </>
  );
}
