// The form of one action on a work item, and the form that gives out new work.
import { useState } from "react";
import { itemPriorities, evidenceKinds } from "../../../shared/site";
import { actionWords, blockerKinds } from "../../../shared/siteDesk";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { PhotoPick, useEntry } from "./deskParts";
const needsNote = [
  "progress",
  "block",
  "help",
  "hold",
  "return",
  "reject",
  "delegate",
  "comment",
];
const milli = (text) =>
  text === "" || text === undefined ? null : Math.round(Number(text) * 1000);
function useForm(projectId, wanted) {
  return useServerData(wanted, "site/desk/form", "", { projectId }).data;
}
// An action that needs no words is done with its button.
export const plainAction = (action) =>
  ["accept", "start", "resume", "unblock"].includes(action);
export function DeskAction({ actor, item, action, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [photos, setPhotos] = useState([]),
    [kind, pickKind] = useState("TECHNICAL_QUERY"),
    [record, pickRecord] = useState(""),
    form = useForm(
      item.projectId,
      ["block", "delegate", "comment"].includes(action),
    ),
    records = form?.blockers[kind] ?? null;
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      named = records?.find((r) => r.id === record);
    save(
      {
        path: "site/desk",
        method: "POST",
        // A later figure of the same day takes the place of one that waits. Two
        // comments are two entries.
        record:
          "desk/" +
          item.id +
          "/" +
          (action === "comment" ? crypto.randomUUID() : action),
        name: item.reference + " · " + t(actionWords[action]),
        projectId: item.projectId,
        photos,
        body: {
          id: item.id,
          version: item.version,
          action,
          note: f.note || undefined,
          proof: f.proof || undefined,
          ...(action === "progress" && { actualMilli: milli(f.actual) }),
          ...(action === "delegate" && { toId: f.toId, until: f.until }),
          ...(action === "comment" && f.mention && { mentions: [f.mention] }),
          ...(action === "block" && {
            blockedBy: {
              kind,
              id: record || undefined,
              number: named?.number ?? (f.number || undefined),
            },
          }),
        },
      },
      done,
    );
  }
  const people = (form?.people ?? []).filter((p) => p.id !== actor.userId);
  return (
    <Overlay title={actionWords[action]} close={close} t={t}>
      <form className="siteForm" onSubmit={submit}>
        <p>
          <b>{item.reference}</b> · {item.title}
        </p>
        {action === "progress" && item.unit && (
          <label>
            {t("Done today")} · {item.unit}
            <input
              name="actual"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              required={item.planned !== null}
            />
          </label>
        )}
        {action === "block" && (
          <>
            <label>
              {t("What stops the work")}
              <select
                value={kind}
                onChange={(e) => {
                  pickKind(e.target.value);
                  pickRecord("");
                }}
              >
                {Object.entries(blockerKinds).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            {records?.length ? (
              <label>
                {t("Which one")}
                <select
                  value={record}
                  onChange={(e) => pickRecord(e.target.value)}
                >
                  <option value="">{t("Not in the list")}</option>
                  {records.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.number} · {r.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {!record && (
              <label>
                {t("Number, if there is one")}
                <input name="number" maxLength={40} />
              </label>
            )}
          </>
        )}
        {action === "delegate" && (
          <>
            <label>
              {t("Person")}
              <select name="toId" required defaultValue="">
                <option value="" disabled>
                  {t("Choose")}
                </option>
                {(form?.people ?? [])
                  .filter(
                    (p) => ![item.holder.id, item.reviewer?.id].includes(p.id),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.designation}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t("Until")}
              <input name="until" type="date" required min={item.today} />
            </label>
          </>
        )}
        <label>
          {t(needsNote.includes(action) ? "Remark" : "Remark, if any")}
          <textarea
            name="note"
            rows={3}
            maxLength={1000}
            required={needsNote.includes(action)}
          />
        </label>
        {action === "comment" && people.length > 0 && (
          <label>
            {t("Call a person")}
            <select name="mention" defaultValue="">
              <option value="">{t("Nobody")}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.designation}
                </option>
              ))}
            </select>
          </label>
        )}
        {action === "submit" && item.evidence === "REFERENCE" && (
          <label>
            {t("Book or note number")}
            <input name="proof" maxLength={200} />
          </label>
        )}
        {["progress", "submit", "help", "block", "comment"].includes(
          action,
        ) && (
          <PhotoPick
            {...{ actor, photos, t }}
            projectId={item.projectId}
            change={setPhotos}
          />
        )}
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(actionWords[action])}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// New work: for oneself, or for a person of the project with the right to assign.
export function AssignWork({
  actor,
  projects,
  project,
  from = null,
  close,
  done,
  t,
}) {
  const [projectId, choose] = useState(
      (projects.find((p) => p.code === project) ?? projects[0]).code,
    ),
    form = useForm(projectId, true),
    { busy, save, error } = useEntry(actor, t),
    [wbs, setWbs] = useState(from?.wbsCode ?? ""),
    [drawings, setDrawings] = useState({ refs: null, removed: [] });
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    save(
      {
        path: "site/desk",
        method: "POST",
        record: "desk/new/" + crypto.randomUUID(),
        name: f.title,
        projectId,
        body: {
          action: "assign",
          projectId,
          kind: from ? "FOLLOW_UP" : f.kind,
          title: f.title,
          detail: from
            ? [t("Follow-up of") + " " + from.reference, f.detail]
                .filter(Boolean)
                .join(". ")
            : f.detail || undefined,
          ownerId: f.ownerId || undefined,
          reviewerId: f.reviewerId || undefined,
          wbsCode: wbs || undefined,
          location: f.location || undefined,
          heightMilli: milli(f.height) || undefined,
          depthMilli: milli(f.depth) || undefined,
          machineIds: f.crane ? [f.crane] : undefined,
          plannedMilli: milli(f.planned) ?? undefined,
          unit: f.unit || undefined,
          crewNeeded: f.crewNeeded ? Number(f.crewNeeded) : undefined,
          priority: f.priority,
          evidence: f.evidence,
          dueOn: f.dueOn,
          day: f.kind === "PLAN" ? f.dueOn : undefined,
          ...(drawings.refs && {
            drawingRefs: drawings.refs.map(({ drawingId, revisionId }) => ({
              drawingId,
              revisionId,
            })),
          }),
        },
      },
      done,
    );
  }
  return (
    <Overlay
      title={from ? "Assign follow-up" : "Assign work"}
      close={close}
      t={t}
    >
      <form className="siteForm" onSubmit={submit}>
        {projects.length > 1 && !from && (
          <label>
            {t("Project")}
            <select value={projectId} onChange={(e) => choose(e.target.value)}>
              {projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("What is to be done")}
          <input name="title" required maxLength={200} />
        </label>
        <div className="sitePair">
          {!from && (
            <label>
              {t("Kind")}
              <select name="kind" defaultValue="TASK">
                <option value="TASK">{t("Task")}</option>
                <option value="PLAN">{t("Planned work")}</option>
              </select>
            </label>
          )}
          <label>
            {t("Due date")}
            <input
              name="dueOn"
              type="date"
              required
              min={form?.today}
              defaultValue={form?.today}
              key={form?.today}
            />
          </label>
        </div>
        {form?.canAssign && (
          <div className="sitePair">
            <label>
              {t("For")}
              <select name="ownerId" defaultValue={actor.userId}>
                {form.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Checked by")}
              <select name="reviewerId" defaultValue="">
                <option value="">{t("Nobody")}</option>
                {form.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label>
          {t("WBS code")}
          <select value={wbs} onChange={(e) => setWbs(e.target.value)}>
            <option value="">{t("None")}</option>
            {(form?.wbs ?? []).map((w) => (
              <option key={w.code} value={w.code}>
                {w.code} · {w.name}
              </option>
            ))}
          </select>
        </label>
        <DrawingRefPicker
          key={projectId}
          {...{ actor, projectId }}
          wbsCode={wbs}
          refs={drawings.refs}
          removed={drawings.removed}
          change={setDrawings}
        />
        <label>
          {t("Place")}
          <input
            name="location"
            maxLength={200}
            defaultValue={from?.location ?? ""}
          />
        </label>
        {!from && (
          <>
            <div className="sitePair">
              <label>
                {t("Height of the work, m")}
                <input name="height" type="number" inputMode="decimal" min="0" max="1000" step="0.001" />
              </label>
              <label>
                {t("Depth of the work, m")}
                <input name="depth" type="number" inputMode="decimal" min="0" max="1000" step="0.001" />
              </label>
            </div>
            {form?.cranes.length > 0 && (
              <label>
                {t("Crane")}
                <select name="crane" defaultValue="">
                  <option value="">{t("None")}</option>
                  {form.cranes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <div className="sitePair">
          <label>
            {t("Planned quantity")}
            <input
              name="planned"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
            />
          </label>
          <label>
            {t("Unit")}
            <input name="unit" maxLength={20} />
          </label>
        </div>
        <div className="sitePair">
          <label>
            {t("Priority")}
            <select name="priority" defaultValue="NORMAL">
              {Object.entries(itemPriorities).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Proof needed")}
            <select name="evidence" defaultValue="NONE">
              {Object.entries(evidenceKinds).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t("Remark, if any")}
          <textarea name="detail" rows={2} maxLength={900} />
        </label>
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !form}>
            {t("Assign work")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
