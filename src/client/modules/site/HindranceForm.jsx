// A hindrance as it is written at the site, also without signal. What stopped,
// whose cause and since when come first; the rest can follow.
import { useEffect, useRef, useState } from "react";
import { ClipboardList, Plus, TriangleAlert, Trash2 } from "lucide-react";
import { hindranceCauses } from "../../../shared/site";
import { evidenceKinds } from "../../../shared/siteHindrance";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { toldOf } from "./hindranceParts";
import { PhotoPick, SiteQueue, useEntry } from "./deskParts";
// A time of the site: the field shows Indian time wherever the phone is.
export const localTime = (at) =>
  new Date(at + 5.5 * 3600000).toISOString().slice(0, 16);
export const indiaTime = (text) => (text ? text + ":00+05:30" : undefined);
export const idleBody = (lines) =>
  lines.map((l) => ({
    kind: l.kind,
    ...(l.kind === "PLANT"
      ? { machineId: l.machineId }
      : {
          trade: l.trade,
          skill: l.skill ?? undefined,
          contractor: l.contractor ?? undefined,
          count: Number(l.count),
        }),
    ...(l.days && { daysMilli: Math.round(Number(l.days) * 1000) }),
  }));
const tradeName = (x) => [x.trade, x.skill, x.contractor].filter(Boolean).join(" · ");
/** The people and machines that stand still. `idle` are the lines, `form` the choices. */
export function IdleFields({ t, idle, change, form }) {
  const edit = (i, more) =>
      change(idle.map((l, n) => (n === i ? { ...l, ...more } : l))),
    left = {
      trades: (form?.trades ?? []).filter(
        (x) => !idle.some((l) => l.kind === "LABOUR" && tradeName(l) === tradeName(x)),
      ),
      machines: (form?.machines ?? []).filter(
        (m) => !idle.some((l) => l.machineId === m.id),
      ),
    };
  function add(value) {
    const [kind, index] = value.split(":"),
      x = left[kind]?.[index];
    if (x)
      change([
        ...idle,
        kind === "trades"
          ? { kind: "LABOUR", ...x, count: 1, days: "" }
          : { kind: "PLANT", machineId: x.id, machine: x.name + " · " + x.tag, count: 1, days: "" },
      ]);
  }
  return (
    <div className="hindIdle">
      {idle.map((l, i) => (
        <div key={l.machineId ?? tradeName(l)} className="hindIdleLine">
          <b>{l.machine ?? tradeName(l)}</b>
          {l.kind === "LABOUR" && (
            <label>
              {t("People")}
              <input
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                required
                value={l.count}
                onChange={(e) => edit(i, { count: e.target.value })}
              />
            </label>
          )}
          <label>
            {t("Idle days")}
            <input
              type="number"
              inputMode="decimal"
              min="0.5"
              step="0.5"
              placeholder={t("All")}
              value={l.days ?? ""}
              onChange={(e) => edit(i, { days: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="hindOff"
            aria-label={t("Remove") + " · " + (l.machine ?? tradeName(l))}
            onClick={() => change(idle.filter((x) => x !== l))}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <label>
        {t("Add idle labour or a machine")}
        <select value="" onChange={(e) => add(e.target.value)}>
          <option value="">{t("Choose")}</option>
          <optgroup label={t("Labour")}>
            {left.trades.map((x, i) => (
              <option key={tradeName(x)} value={"trades:" + i}>
                {tradeName(x)}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("Machines")}>
            {left.machines.map((m, i) => (
              <option key={m.id} value={"machines:" + i}>
                {m.name} · {m.tag}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    </div>
  );
}
const blank = {
  title: "",
  detail: "",
  cause: "",
  partyName: "",
  workOrderId: "",
  location: "",
  ended: false,
  to: "",
  works: [],
  evidence: [],
  idle: [],
  idleNote: "",
  photos: [],
  refs: null,
  removed: [],
};
const written = (d) => ({
  ...blank,
  title: d.title,
  detail: d.detail ?? "",
  cause: d.cause,
  partyName: d.partyName ?? "",
  workOrderId: d.workOrderId ?? "",
  location: d.location ?? "",
  from: localTime(Date.parse(d.from)),
  ended: !!d.to,
  to: d.to ? localTime(Date.parse(d.to)) : "",
  works: d.works,
  evidence: d.evidence,
  idle: d.idle.map((l) => ({
    ...l,
    days: l.ownDaysMilli ? String(l.ownDaysMilli / 1000) : "",
  })),
  idleNote: d.idleNote ?? "",
  refs: d.drawings,
});
function faultOf(f) {
  if (!f.cause) return "Choose whose cause it was";
  if (!f.title.trim()) return "Write why the work stopped";
  if (!f.from) return "Check when the work stopped";
  if (f.cause === "SUBCONTRACTOR" && !f.workOrderId) return "Choose the work order";
  if (f.ended && !(f.to > f.from)) return "Check when the work started again";
  return "";
}
/** `record` is a draft that is changed; without it the form makes a new one. */
export function HindranceForm({ actor, t, projectId, workItemId = "", record = null, back, done }) {
  const phone = usePhone(699),
    { data: form, error: missing } = useServerData(
      true,
      "site/hindrances/form",
      "",
      { projectId, ...(workItemId && { workItemId }) },
      "",
      true,
    ),
    [f, set] = useState(() =>
      record ? written(record) : { ...blank, from: localTime(Date.now()) },
    ),
    [fault, tell] = useState(""),
    [told, say] = useState(""),
    filled = useRef(false),
    { busy, save, error } = useEntry(actor, t),
    change = (more) => {
      tell("");
      set((now) => ({ ...now, ...more }));
    },
    item = form?.item;
  // The blocked work item gives what it knows; nothing that is typed goes away.
  useEffect(() => {
    if (!item || filled.current) return;
    filled.current = true;
    set((now) => ({
      ...now,
      title: now.title || item.note || item.title,
      location: now.location || item.location || "",
      works: now.works.length
        ? now.works
        : item.activityId || item.wbsCode
          ? [
              {
                activityId: item.activityId,
                wbsCode: item.wbsCode,
                code: item.wbsCode ?? item.reference,
                title: item.title,
              },
            ]
          : [],
      refs: now.refs ?? (item.drawingRefs.length ? item.drawingRefs : null),
      evidence:
        item.query && !now.evidence.length
          ? [
              {
                kind: "TECHNICAL_QUERY",
                id: item.query,
                number: form.queries.find((q) => q.id === item.query)?.reference,
              },
            ]
          : now.evidence,
    }));
  }, [item, form]);
  // What waited on this phone is on the server now: the register shows it.
  useEffect(() => {
    if (!told) return;
    window.addEventListener("cls-files-synced", back);
    return () => window.removeEventListener("cls-files-synced", back);
  }, [told, back]);
  function store(send) {
    const bad = faultOf(f);
    if (bad) return tell(bad);
    save(
      {
        path: "site/hindrances" + (record ? "/" + record.id : ""),
        method: record ? "PUT" : "POST",
        record: record ? "hindrance/" + record.id : "hindrance/" + projectId + "/" + f.from,
        name: t("Hindrance") + " · " + f.title.trim(),
        projectId,
        photos: f.photos,
        body: {
          ...(record ? { version: record.version } : { projectId }),
          ...(workItemId && { workItemId }),
          title: f.title.trim(),
          detail: f.detail.trim() || undefined,
          cause: f.cause,
          partyName:
            f.cause === "SUBCONTRACTOR" ? undefined : f.partyName.trim() || undefined,
          workOrderId: f.cause === "SUBCONTRACTOR" ? f.workOrderId : undefined,
          location: f.location.trim() || undefined,
          from: indiaTime(f.from),
          to: f.ended ? indiaTime(f.to) : undefined,
          works: f.works.map(({ activityId, wbsCode }) => ({
            activityId: activityId ?? undefined,
            wbsCode: wbsCode ?? undefined,
          })),
          evidence: f.evidence.map(({ kind, id, number }) => ({ kind, id, number })),
          idle: idleBody(f.idle),
          idleNote: f.idleNote.trim() || undefined,
          ...(f.refs && {
            drawingRefs: f.refs.map(({ drawingId, revisionId }) => ({ drawingId, revisionId })),
          }),
          send,
        },
      },
      (answer) =>
        answer.queued || answer.conflict ? say(toldOf(answer)) : done(answer.result?.id),
    );
  }
  const sent = !!told,
    buttons = [
      <button
        key="send"
        type="button"
        className="primary"
        disabled={busy || sent}
        onClick={() => store(true)}
      >
        {t("Send")}
      </button>,
      <button key="save" type="button" disabled={busy || sent} onClick={() => store(false)}>
        {t("Save draft")}
      </button>,
    ];
  return (
    <div className="sitePage">
      <PageHeader
        title={record?.reference ?? t("New hindrance")}
        parent={t("Hindrance register")}
        glyph={<TriangleAlert />}
        t={t}
        back={back}
      />
      <SiteQueue actor={actor} project={projectId} />
      {told && (
        <p className="siteCard siteNote" role="status">
          {t(told)}
        </p>
      )}
      <div className="siteList siteScroll hindForm" data-form={record?.reference ?? "new"}>
        <section className="siteCard">
          <DeskSection title={t("What stopped")} icon={TriangleAlert}>
            <div className="siteForm">
              {record?.sentBack && (
                <p className="siteWarn" role="note">
                  {t("Sent back")} · {record.sentBack}
                </p>
              )}
              {item && (
                <p className="siteNote">
                  <b>{item.reference}</b> · {item.title}
                </p>
              )}
              <fieldset className="hindCause">
                <legend>{t("Whose cause")}</legend>
                <DeskTabs label={t("Whose cause")}>
                  {Object.entries(hindranceCauses).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      data-cause={k}
                      aria-pressed={f.cause === k}
                      onClick={() => change({ cause: k, partyName: "" })}
                    >
                      {t(label)}
                    </button>
                  ))}
                </DeskTabs>
              </fieldset>
              <label>
                {t("Why did the work stop")}
                <textarea
                  rows={2}
                  maxLength={200}
                  value={f.title}
                  onChange={(e) => change({ title: e.target.value })}
                />
              </label>
              {f.cause === "SUBCONTRACTOR" ? (
                <label>
                  {t("Work order")}
                  <select
                    value={f.workOrderId}
                    onChange={(e) => change({ workOrderId: e.target.value })}
                  >
                    <option value="">{t("Choose")}</option>
                    {(form?.orders ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference} · {o.firm}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                f.cause &&
                f.cause !== "WEATHER" && (
                  <label>
                    {t(
                      f.cause === "CLIENT"
                        ? "Client"
                        : f.cause === "OURS"
                          ? "Our department"
                          : "Responsible",
                    )}
                    <input
                      value={f.partyName}
                      maxLength={120}
                      placeholder={f.cause === "CLIENT" ? form?.client : ""}
                      onChange={(e) => change({ partyName: e.target.value })}
                    />
                  </label>
                )
              )}
              <div className="sitePair">
                <label>
                  {t("Stopped at")}
                  <input
                    type="datetime-local"
                    value={f.from}
                    min={!record && form ? form.oldest + "T00:00" : undefined}
                    max={localTime(Date.now())}
                    onChange={(e) => change({ from: e.target.value })}
                  />
                </label>
                {f.ended && (
                  <label>
                    {t("Started again at")}
                    <input
                      type="datetime-local"
                      value={f.to}
                      min={f.from}
                      max={localTime(Date.now())}
                      onChange={(e) => change({ to: e.target.value })}
                    />
                  </label>
                )}
              </div>
              <label className="hindCheck">
                <input
                  type="checkbox"
                  checked={f.ended}
                  onChange={(e) =>
                    change({
                      ended: e.target.checked,
                      to: e.target.checked ? f.to || localTime(Date.now()) : "",
                    })
                  }
                />
                {t("The work has started again")}
              </label>
              <label>
                {t("Place")}
                <input
                  value={f.location}
                  maxLength={200}
                  onChange={(e) => change({ location: e.target.value })}
                />
              </label>
              <PhotoPick
                {...{ actor, projectId, t }}
                photos={f.photos}
                change={(photos) => change({ photos })}
              />
              {!phone && <div className="siteActs">{buttons}</div>}
              {fault && <p role="alert">{t(fault)}</p>}
              {error}
            </div>
          </DeskSection>
        </section>
        <section className="siteCard" data-more>
          <DeskSection
            title={t("Work, evidence and idle labour")}
            icon={ClipboardList}
            initial={!phone || !!record}
          >
            {!form ? (
              <ItemWait error={missing} t={t} />
            ) : (
              <More {...{ actor, projectId, t, f, change, form }} />
            )}
          </DeskSection>
        </section>
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
function More({ actor, projectId, t, f, change, form }) {
  const [kind, pick] = useState("LETTER"),
    [number, write] = useState(""),
    has = (x) =>
      f.works.some((w) =>
        x.activityId ? w.activityId === x.activityId : !w.activityId && w.wbsCode === x.wbsCode,
      );
  function addWork(value) {
    const [list, index] = value.split(":"),
      x = form[list]?.[index];
    if (!x) return;
    const work =
      list === "activities"
        ? { activityId: x.id, wbsCode: x.wbsCode, code: x.code, title: x.title }
        : { activityId: null, wbsCode: x.code, code: x.code, title: x.name };
    if (!has(work)) change({ works: [...f.works, work] });
  }
  function addEvidence() {
    const query = kind === "TECHNICAL_QUERY" && form.queries.find((q) => q.id === number),
      line = query
        ? { kind, id: query.id, number: query.reference }
        : { kind, number: number.trim() };
    if (!line.number || (kind === "TECHNICAL_QUERY" && !query)) return;
    change({ evidence: [...f.evidence, line] });
    write("");
  }
  return (
    <div className="siteForm">
      {f.works.length > 0 && (
        <Picked
          {...{ t }}
          rows={f.works.map((w) => [w.title || w.code, w.code])}
          drop={(i) => change({ works: f.works.filter((_, n) => n !== i) })}
        />
      )}
      <label>
        {t("Work affected")}
        <select value="" onChange={(e) => addWork(e.target.value)}>
          <option value="">{t("Choose an activity or a WBS line")}</option>
          <optgroup label={t("Activities")}>
            {form.activities.map((a, i) => (
              <option key={a.id} value={"activities:" + i}>
                {a.title + (a.critical ? " · " + t("Critical") : "")}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("WBS")}>
            {form.wbs.map((w, i) => (
              <option key={w.code} value={"wbs:" + i}>
                {w.code} · {w.name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {f.evidence.length > 0 && (
        <Picked
          {...{ t }}
          rows={f.evidence.map((e) => [e.number, t(evidenceKinds[e.kind])])}
          drop={(i) => change({ evidence: f.evidence.filter((_, n) => n !== i) })}
        />
      )}
      <div className="hindEvidence">
        <label>
          {t("Evidence")}
          <select
            value={kind}
            onChange={(e) => {
              pick(e.target.value);
              write("");
            }}
          >
            {Object.entries(evidenceKinds).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Number")}
          {kind === "TECHNICAL_QUERY" ? (
            <select value={number} onChange={(e) => write(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {form.queries.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.reference} · {q.question}
                </option>
              ))}
            </select>
          ) : (
            <input value={number} maxLength={80} onChange={(e) => write(e.target.value)} />
          )}
        </label>
        <button type="button" onClick={addEvidence}>
          <Plus size={15} aria-hidden="true" />
          {t("Add")}
        </button>
      </div>
      <DrawingRefPicker
        actor={actor}
        projectId={projectId}
        refs={f.refs}
        removed={f.removed}
        change={(next) => change(next)}
      />
      <IdleFields {...{ t, form }} idle={f.idle} change={(idle) => change({ idle })} />
      <label>
        {t("Note on idle labour")}
        <input
          value={f.idleNote}
          maxLength={300}
          onChange={(e) => change({ idleNote: e.target.value })}
        />
      </label>
      <label>
        {t("Detail")}
        <textarea
          rows={3}
          maxLength={1000}
          value={f.detail}
          onChange={(e) => change({ detail: e.target.value })}
        />
      </label>
    </div>
  );
}
const Picked = ({ rows, drop, t }) => (
  <ul className="siteChanges hindPicked">
    {rows.map(([name, small], i) => (
      <li key={name + small}>
        <span>
          <b>{name}</b>
          <small>{small}</small>
        </span>
        <button
          type="button"
          className="hindOff"
          aria-label={t("Remove") + " · " + name}
          onClick={() => drop(i)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </li>
    ))}
  </ul>
);
