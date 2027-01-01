// One sheet of the daily measurement: written by the person at the site, also
// without signal, and read by the people who check and approve it.
import { useEffect, useRef, useState } from "react";
import { Camera, FileText, Pencil, Plus, Ruler } from "lucide-react";
import { measurePath, needsReason, overPlan } from "../../../shared/siteMeasure";
import { fullDate } from "../../../shared/longDate";
import { PhotoField } from "../../platform/forms/capture";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { AddRow, RowForm } from "./MeasureForm";
import { grouped, MeasureRow, Photos, SheetState } from "./measureParts";
import { clock, Facts, shortDay, SiteQueue, useEntry } from "./deskParts";
import { SiteProtocol } from "./SiteProtocol";
const milli = (text) => Math.round(Number(text) * 1000);
const blank = (x) => ({
  key: x.workItemId ?? crypto.randomUUID(),
  photoIds: [],
  photos: [],
  working: [],
  quantity: "",
  words: [],
  ...x,
});
const written = (r) => ({
  ...r,
  key: r.id,
  photos: [],
  quantity: String(r.doneMilli / 1000),
});
export const isFilled = (r) => r.quantity !== "" || r.working.length > 0;
// What the page can say before the server does, also without signal. The server
// checks all of it again.
export function wordsOf(r, form) {
  const out = r.ncrs?.length ? ["NCR"] : [];
  if (r.quantity === "") return out;
  const done = milli(r.quantity);
  if (r.room && r.room.before + done > r.room.most) out.push(r.room.word);
  if (form && overPlan(done, r.plannedMilli, form.overPlanPct))
    out.push("ABOVE_PLAN");
  else if (r.plannedMilli > done) out.push("BELOW_PLAN");
  return out;
}
function faultOf(r, form, sending) {
  if (!r.activityId) return "Choose the activity";
  if (!r.location?.trim()) return "Write the place";
  if (!r.unit) return "Choose the unit";
  if (!isFilled(r)) return "Write the quantity";
  if (!r.reason?.trim() && wordsOf(r, form).some((w) => needsReason.includes(w)))
    return "Give a reason for this quantity";
  if (sending && r.photos.length + r.photoIds.length < form.minPhotos)
    return "A photo is missing";
  return "";
}
const bodyOf = (r) => ({
  id: r.id,
  workItemId: r.workItemId ?? undefined,
  workOrderItemId: r.workOrderItemId ?? undefined,
  activityId: r.activityId,
  wbsCode: r.wbsCode ?? undefined,
  location: r.location.trim(),
  unit: r.unit,
  ...(r.working.length
    ? { working: r.working }
    : { quantityMilli: milli(r.quantity) }),
  plannedMilli: r.plannedMilli ?? undefined,
  crew: r.crew ?? undefined,
  crewNeeded: r.crewNeeded ?? undefined,
  foreman: r.foreman || undefined,
  reason: r.reason?.trim() || undefined,
  proof: r.proof || undefined,
  photoIds: r.photoIds,
  ...(Array.isArray(r.elements) && { elements: r.elements.map((e) => e.id) }),
  ...(r.drawingRefs && {
    drawingRefs: r.drawingRefs.map(({ drawingId, revisionId }) => ({
      drawingId,
      revisionId,
    })),
  }),
  ...(r.drawingsRemoved?.length && { drawingsRemoved: r.drawingsRemoved }),
});
/** The rows of a sheet while they are written. `sheet` is null for a new one. */
function Writer({ sheet, projectId, day, actor, t, form, done, back }) {
  const phone = usePhone(699),
    [rows, set] = useState(() => {
      const mine = (sheet?.rows ?? []).map(written),
        there = new Set(mine.map((r) => r.workItemId).filter(Boolean));
      return [
        ...mine,
        ...form.plan.filter((p) => !there.has(p.workItemId)).map(blank),
      ];
    }),
    // A place that has its sheet of the day is not offered again.
    free = [
      { id: "", name: t("The whole project") },
      ...(form.sites.length > 1 ? form.sites : []),
    ].filter((x) => !form.sheets.some((h) => h.siteId === x.id)),
    [siteId, chooseSite] = useState(free[0]?.id ?? ""),
    [open, edit] = useState(""),
    [adding, add] = useState(false),
    [fault, tell] = useState(null),
    { busy, save, error } = useEntry(actor, t),
    change = (key, more) => {
      tell(null);
      set((list) => list.map((r) => (r.key === key ? { ...r, ...more } : r)));
    };
  function store(sending) {
    // A row of the plan that nobody filled is not measured today.
    const filled = rows.filter((r) => isFilled(r) || r.photos.length || r.touched),
      bad = filled.find((r) => faultOf(r, form, sending));
    if (!filled.length) return tell({ words: "Enter the measurement first" });
    if (bad) {
      const words = faultOf(bad, form, sending);
      tell({ key: bad.key, words });
      if (words !== "A photo is missing" && words !== "Write the quantity")
        edit(bad.key);
      return;
    }
    save(
      {
        path: "site/measure-sheets" + (sheet ? "/" + sheet.id : ""),
        method: sheet ? "PUT" : "POST",
        record: ["measure", projectId, day, sheet?.id ?? siteId].join("/"),
        name: t("Daily measurement") + " · " + shortDay(day),
        projectId,
        photos: filled.flatMap((r, row) => r.photos.map((p) => ({ ...p, row }))),
        body: {
          ...(sheet
            ? { version: sheet.version }
            : { projectId, day, siteId: siteId || undefined }),
          rows: filled.map(bodyOf),
          ...(sending && { send: true }),
        },
      },
      done,
    );
  }
  const maySend = !sheet || sheet.canSend,
    buttons = [
      maySend && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => store(true)}
        >
          {t("Send for check")}
        </button>
      ),
      <button
        key="save"
        type="button"
        className={maySend ? undefined : "primary"}
        disabled={busy}
        onClick={() => store(false)}
      >
        {t("Save")}
      </button>,
    ].filter(Boolean),
    current = rows.find((r) => r.key === open);
  return (
    <>
      <div className="siteList siteScroll">
      <section className="siteCard" data-write={day}>
        <DeskSection
          title={fullDate(day)}
          icon={Ruler}
          count={rows.filter(isFilled).length}
        >
          {sheet?.sentBack && (
            <p className="siteWarn" role="note">
              {t("Sent back")} · {sheet.sentBack}
            </p>
          )}
          {sheet?.notReady && (
            <p className="siteNote" role="note" data-not-ready>
              {t(sheet.notReady)}
            </p>
          )}
          {!sheet && free.length > 1 && (
            <div className="siteForm measureSite">
              <label>
                {t("Site")}
                <select value={siteId} onChange={(e) => chooseSite(e.target.value)}>
                  {free.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {!rows.length && (
            <p className="siteNote" role="status">
              {t("No planned work for this day. Add the work that was done.")}
            </p>
          )}
          {grouped(rows).map((list) => (
            <div key={list[0].key} className="measureGroup">
              <h3>{list[0].activity ?? t("The work has no activity")}</h3>
              <ul>
                {list.map((r) => (
                  <MeasureRow
                    key={r.key}
                    row={{ ...r, words: wordsOf(r, form) }}
                    {...{ actor, t }}
                    field={
                      <label className="measureField">
                        <span>
                          {t("Done")} · {r.unit ?? "—"}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.001"
                          aria-label={
                            t("Done") + " · " + (r.location || r.activity || r.work)
                          }
                          aria-invalid={
                            fault?.key === r.key && fault.words === "Write the quantity"
                          }
                          placeholder={r.working.length ? t("From dimensions") : ""}
                          value={r.quantity}
                          // A typed figure takes the place of the dimensions.
                          onChange={(e) =>
                            change(r.key, {
                              quantity: e.target.value,
                              working: [],
                              touched: !!r.id || undefined,
                            })
                          }
                        />
                      </label>
                    }
                    more={
                      <>
                        <div className="measureActs">
                          <PhotoField
                            label={t("Photo")}
                            context={{ projectId, purpose: "PROGRESS" }}
                            language={actor.language}
                            receive={(photo) =>
                              set((all) =>
                                all.map((x) =>
                                  x.key === r.key
                                    ? { ...x, photos: [...x.photos, photo] }
                                    : x,
                                ),
                              )
                            }
                          />
                          <span className="measureCount" data-photos>
                            <Camera size={14} aria-hidden="true" />{" "}
                            {r.photoIds.length + r.photos.length}
                          </span>
                          <button type="button" onClick={() => edit(r.key)}>
                            <Pencil size={15} aria-hidden="true" />
                            {t("Details")}
                          </button>
                        </div>
                        {fault?.key === r.key && (
                          <p className="siteWarn" role="alert">
                            {t(fault.words)}
                          </p>
                        )}
                      </>
                    }
                    photos={
                      sheet && <Photos ids={r.photoIds} photos={sheet.photos} t={t} />
                    }
                  />
                ))}
              </ul>
            </div>
          ))}
          <div className="siteButtons">
            <button type="button" onClick={() => add(true)}>
              <Plus size={15} aria-hidden="true" />
              {t("Add row")}
            </button>
            {!phone && buttons}
          </div>
          {fault && !fault.key && <p role="alert">{t(fault.words)}</p>}
          {error}
        </DeskSection>
      </section>
      {/* Who sent it back and why, and the thread. It is sent with the form above. */}
      {sheet && (
        <SiteProtocol
          key={sheet.version}
          {...{ actor, projectId }}
          docType={sheet.docType}
          docId={sheet.id}
          quiet
        />
      )}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {adding && (
        <AddRow
          {...{ projectId, t }}
          close={() => add(false)}
          pick={(x) => {
            const row = blank(x);
            set((list) => [...list, row]);
            add(false);
            edit(row.key);
          }}
        />
      )}
      {current && (
        <RowForm
          key={open}
          {...{ actor, projectId, day, form, t }}
          row={current}
          wordsOf={(r) => wordsOf(r, form)}
          close={() => edit("")}
          done={(more) => {
            change(open, { ...more, touched: true });
            edit("");
          }}
          remove={
            current.workItemId && !current.id
              ? null
              : () => {
                  set((list) => list.filter((r) => r.key !== open));
                  edit("");
                }
          }
        />
      )}
    </>
  );
}
const useForm = (projectId, day, wanted) =>
  useServerData(wanted, "site/measures/form", "", { projectId, date: day });
// The answer of a save: the sheet, or an entry that waits on this phone.
const toldOf = (answer) =>
  answer.conflict
    ? "The server holds another version. Pick the one to keep."
    : answer.queued
      ? "Saved on this phone. It goes when there is signal."
      : answer.result?.state === "DRAFT"
        ? "Saved"
        : "";
export function NewMeasure({ projectId, day, actor, t, go, back }) {
  const form = useForm(projectId, day, true),
    [told, tell] = useState(""),
    waiting = useRef(false),
    [version, bump] = useState(0),
    // An entry that waited went out: the sheet is there now.
    { data } = useServerData(
      version > 0,
      "site/measures/day",
      "",
      { projectId, date: day },
      String(version),
    );
  useEffect(() => {
    const look = () => waiting.current && bump((n) => n + 1);
    window.addEventListener("cls-files-synced", look);
    return () => window.removeEventListener("cls-files-synced", look);
  }, []);
  // The day has its sheet already, or the entry of this phone made it.
  const there =
    data?.sheets.at(-1) ??
    (form.data && form.data.sites.length < 2 && !waiting.current
      ? form.data.sheets[0]
      : null);
  useEffect(() => {
    if (there) go(measurePath, "All", there.id, projectId, {}, true);
  }, [there?.id]);
  return (
    <div className="sitePage">
      <PageHeader
        title={t("New sheet")}
        parent={t("Daily measurement")}
        glyph={<Ruler />}
        t={t}
        back={back}
      />
      <SiteQueue actor={actor} project={projectId} />
      {told && (
        <p className="siteCard siteNote" role="status">
          {t(told)}
        </p>
      )}
      {!form.data || there ? (
        <ItemWait error={form.error} t={t} />
      ) : (
        <Writer
          {...{ projectId, day, actor, t, back }}
          sheet={null}
          form={form.data}
          done={(answer) => {
            if (answer.queued || answer.conflict) {
              waiting.current = true;
              tell(toldOf(answer));
            } else go(measurePath, "All", answer.result.id, projectId, {}, true);
          }}
        />
      )}
    </div>
  );
}
export function MeasureSheet({ id, actor, t, go, back }) {
  const [version, bump] = useState(0),
    [told, tell] = useState(""),
    refresh = () => bump((n) => n + 1),
    { data: d, error } = useServerData(
      true,
      "site/measure-sheets/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    form = useForm(d?.projectId, d?.day, !!d?.canEdit);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  return (
    <div className="sitePage">
      <PageHeader
        title={d?.reference ?? t("Daily measurement")}
        parent={t("Daily measurement")}
        glyph={<Ruler />}
        t={t}
        back={() => back(d?.day)}
      />
      {d && <SiteQueue actor={actor} project={d.projectId} />}
      {told && (
        <p className="siteCard siteNote" role="status">
          {t(told)}
        </p>
      )}
      {!d ? (
        <ItemWait error={error} t={t} />
      ) : d.canEdit ? (
        !form.data ? (
          <ItemWait error={form.error} t={t} />
        ) : (
          <Writer
            // A sheet that was saved shows what the server holds now.
            key={d.version}
            {...{ actor, t }}
            sheet={d}
            projectId={d.projectId}
            day={d.day}
            form={form.data}
            back={back}
            done={(answer) => {
              tell(toldOf(answer));
              refresh();
            }}
          />
        )
      ) : (
        <div className="siteList">
          <section className="siteCard" data-sheet={d.reference}>
            <DeskSection title={fullDate(d.day)} icon={FileText} count={d.rows.length}>
              <div className="siteHead">
                <h3>
                  {d.project}
                  <small>{[d.projectId, d.site].filter(Boolean).join(" · ")}</small>
                </h3>
                <SheetState {...d} t={t} />
              </div>
              <Facts
                rows={[
                  [t("Made by"), d.maker],
                  [t("Sent"), d.sentAt && shortDay(d.sentAt) + " · " + clock(d.sentAt)],
                  [
                    t("Without signal"),
                    d.offline && d.madeAt
                      ? shortDay(d.madeAt) + " · " + clock(d.madeAt)
                      : null,
                  ],
                ]}
              />
              {grouped(d.rows).map((list) => (
                <div key={list[0].id} className="measureGroup">
                  <h3>{list[0].activity}</h3>
                  <ul>
                    {list.map((r) => (
                      <MeasureRow
                        key={r.id}
                        row={r}
                        {...{ actor, t }}
                        photos={<Photos ids={r.photoIds} photos={d.photos} t={t} />}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </DeskSection>
          </section>
          <SiteProtocol
            {...{ actor }}
            docType={d.docType}
            docId={d.id}
            projectId={d.projectId}
            onChange={refresh}
          />
        </div>
      )}
    </div>
  );
}
