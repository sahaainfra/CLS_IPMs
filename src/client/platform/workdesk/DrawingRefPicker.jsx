import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, FileText, Plus, X } from "lucide-react";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { api } from "../api/client";
import { keptDrawings, markChecked } from "../device/drawingShelf";
import { Overlay } from "../shell/ShellParts";
import {
  drawingText,
  DrawingViewer,
  spoken,
  supersededWords,
} from "./DrawingFile";
import "./drawingRefs.css";
const root = "engg/drawing-refs",
  nameOf = (x) => x.drawingNo + " Rev " + x.revision;
// A pop-up stands beside the page, not inside the form that opened it.
const beside = (children) =>
  createPortal(children, document.querySelector(".frame") ?? document.body);
// What became of these revisions. Asked again when the signal comes back, so
// that a person sees "Superseded by Rev C" before the drawing is used.
function useStates(actor, refs) {
  const [states, set] = useState(new Map()),
    ids = refs.map((x) => x.revisionId).join();
  useEffect(() => {
    if (!ids) return;
    let active = true;
    const read = () =>
      navigator.onLine &&
      api(root + "/state", { query: { revisions: ids } })
        .then((list) => {
          if (active) set(new Map(list.map((x) => [x.revisionId, x])));
          return markChecked(actor, list);
        })
        .catch(() => {});
    read();
    window.addEventListener("online", read);
    return () => {
      active = false;
      window.removeEventListener("online", read);
    };
  }, [ids, actor]);
  return states;
}
// The drawings of a record as chips. `old` says in the words of the record that
// a later revision came; without it the words are "Superseded by Rev C".
export function DrawingRefChips({
  refs,
  actor,
  old = undefined,
  remove = undefined,
  replace = undefined,
}) {
  const t = drawingText(actor.language),
    [open, view] = useState(null);
  return (
    <>
      <ul className="drawChips">
        {refs.map((x) => {
          const words = supersededWords(x, t),
            late = words && (old ? old(x) : words),
            openable = x.fileUrl !== null;
          return (
            <li key={x.revisionId} data-drawing={x.drawingNo} data-old={!!late || undefined}>
              <span className="drawChip">
                {openable ? (
                  <button
                    type="button"
                    className="drawName"
                    aria-label={t("Open {drawing}", { drawing: nameOf(x) })}
                    onClick={() => view(x)}
                  >
                    <FileText size={15} aria-hidden="true" />
                    <b>{nameOf(x)}</b>
                  </button>
                ) : (
                  <b className="drawName">{nameOf(x)}</b>
                )}
                {remove && (
                  <button
                    type="button"
                    className="drawOff"
                    aria-label={t("Remove {drawing}", { drawing: nameOf(x) })}
                    onClick={() => remove(x)}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </span>
              <span className="drawTitle">
                {x.title}
                {x.from && (
                  <small>
                    {x.from.kind === "WBS"
                      ? t("From WBS {code}", { code: x.from.code })
                      : t("From the work of this record")}
                  </small>
                )}
              </span>
              {late && (
                <strong className="drawOld">
                  {late}
                  {replace && " · " + t("It cannot be saved")}
                </strong>
              )}
              {late && replace && x.inForce && (
                <button type="button" className="drawNew" onClick={() => replace(x)}>
                  {t("Pick Rev {revision}", { revision: x.inForce })}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {open &&
        beside(
          <DrawingViewer actor={actor} drawing={open} close={() => view(null)} />,
        )}
    </>
  );
}
const kept = (list, projectId) =>
  list
    .filter((x) => x.projectId === projectId && x.statusWord === "In use")
    .map((x) => ({ ...x, from: null }));
// The sheet: the drawings of this work first, then the others of the project.
// Only released revisions in use come from the server; nothing can be typed in.
function PickSheet({ actor, projectId, work, refs, first, use, close }) {
  const t = drawingText(actor.language),
    [q, search] = useState(first),
    [found, set] = useState(null),
    [picked, pick] = useState(refs),
    [open, view] = useState(null);
  const query = JSON.stringify({
    projectId,
    size: 50,
    ...Object.fromEntries(Object.entries({ ...work, q }).filter(([, v]) => v)),
  });
  useEffect(() => {
    const control = new AbortController(),
      timer = setTimeout(
        () =>
          (navigator.onLine
            ? api(root, { query: JSON.parse(query), signal: control.signal })
            : Promise.reject(Error("offline"))
          )
            .then((x) => !control.signal.aborted && set(x))
            .catch(async (error) => {
              if (control.signal.aborted) return;
              if (error.status) return set({ rows: [], error });
              // Without signal: what this phone kept.
              const list = await keptDrawings(actor).catch(() => []),
                text = JSON.parse(query).q?.toLowerCase() ?? "";
              set({
                offline: true,
                rows: kept(list, projectId).filter((x) =>
                  (x.drawingNo + " " + x.title).toLowerCase().includes(text),
                ),
              });
            }),
        q ? 250 : 0,
      );
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [query, actor]);
  const has = (x) => picked.some((p) => p.revisionId === x.revisionId),
    // Another revision of a picked drawing takes its place.
    toggle = (x) =>
      pick(
        has(x)
          ? picked.filter((p) => p.revisionId !== x.revisionId)
          : [...picked.filter((p) => p.drawingId !== x.drawingId), x],
      ),
    rows = found?.rows ?? [],
    fits = rows.filter((x) => x.from),
    more = (found?.page?.total ?? 0) - rows.length,
    name = work.wbs
      ? "WBS " + work.wbs
      : t(work.activityId ? "this activity" : "this place"),
    groups = [
      [t("Drawings of {work}", { work: name }), fits],
      [
        t(fits.length ? "Other drawings of the project" : "Drawings of the project"),
        rows.filter((x) => !x.from),
      ],
    ].filter(([, list]) => list.length);
  // The file takes the place of the list and gives it back, with what was picked.
  if (open)
    return (
      <DrawingViewer actor={actor} drawing={open} close={() => view(null)} />
    );
  return (
    <Overlay title={t("Pick drawings")} close={close} t={spoken(actor)}>
      <div className="drawPick">
        <input
          type="search"
          value={q}
          aria-label={t("Search number or title")}
          placeholder={t("Search number or title")}
          onChange={(e) => search(e.target.value)}
        />
        {found?.offline && (
          <p className="drawNote" role="note">
            {t("Without signal: the drawings that you opened on this phone")}
          </p>
        )}
        {found?.error && <p role="alert">{found.error.message}</p>}
        {!found && <p role="status">{t("Loading")}</p>}
        {found && !found.error && !rows.length && (
          <p role="status">{t("No drawing found")}</p>
        )}
        <div className="drawList">
          {groups.map(([title, list]) => (
            <section key={title} aria-label={title}>
              <h3>{title}</h3>
              <ul className="drawRows">
                {list.map((x) => (
                  <li key={x.revisionId} data-drawing={x.drawingNo}>
                    <span>
                      <b>{nameOf(x)}</b>
                      <small>{x.title}</small>
                      <small>
                        {found.offline
                          ? t("Checked {time}", { time: longDateTime(x.checkedAt) })
                          : x.issuedAt &&
                            t("Issued {date}", { date: fullDate(x.issuedAt) })}
                      </small>
                    </span>
                    <span className="drawActs">
                      {x.fileUrl && (
                        <button
                          type="button"
                          aria-label={t("Open {drawing}", { drawing: nameOf(x) })}
                          onClick={() => view(x)}
                        >
                          {t("Open")}
                        </button>
                      )}
                      <button
                        type="button"
                        className={has(x) ? undefined : "primary"}
                        aria-pressed={has(x)}
                        aria-label={t("Pick {drawing}", { drawing: nameOf(x) })}
                        onClick={() => toggle(x)}
                      >
                        {has(x) && <Check size={15} aria-hidden="true" />}
                        {t(has(x) ? "Picked" : "Pick")}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {more > 0 && (
            <p className="drawNote">
              {t(
                "More drawings match: {count}. Write more of the number or the title.",
                { count: more },
              )}
            </p>
          )}
          <p className="drawNote">
            {t(
              "Only drawings released for construction are offered. Superseded ones and those for review or approval never show here.",
            )}
          </p>
        </div>
        <div className="drawFoot">
          <button type="button" onClick={close}>
            {t("Cancel")}
          </button>
          <button type="button" className="primary" onClick={() => use(picked)}>
            {t("Use drawings: {count}", { count: picked.length })}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
// A drawing that comes from the work leaves the record only with a reason.
function RemoveSheet({ actor, drawing, done, close }) {
  const t = drawingText(actor.language);
  return (
    <Overlay
      title={t("Remove {drawing}", { drawing: nameOf(drawing) })}
      close={close}
      t={spoken(actor)}
    >
      <form
        className="drawPick"
        onSubmit={(e) => {
          // React hands this event on to the form around the picker.
          e.preventDefault();
          e.stopPropagation();
          done(String(new FormData(e.currentTarget).get("reason")).trim());
        }}
      >
        <p>
          {t(
            "This drawing comes from the work. Say why it does not belong to this record.",
          )}
        </p>
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} required minLength={5} maxLength={300} />
        </label>
        <div className="drawFoot">
          <button type="button" onClick={close}>
            {t("Cancel")}
          </button>
          <button className="primary">{t("Remove")}</button>
        </div>
      </form>
    </Overlay>
  );
}
/**
 * The field "Drawings" of every form that names drawings. The drawings of the
 * work are there when the form opens; the person takes one off with a reason or
 * adds another. The server checks everything again (attachDrawingRefs).
 * refs: null until the drawings of the work are known. Send null as it is: the
 * server then attaches them. change: receives { refs, removed }.
 * @param {{actor:any,projectId:string,wbsCode?:string,activityId?:string,locationId?:string,
 *  refs:any[]|null,removed?:{drawingId:string,reason:string}[],change:(next:{refs:any[]|null,removed:any[]})=>void}} props
 */
export function DrawingRefPicker({
  actor,
  projectId,
  wbsCode = "",
  activityId = "",
  locationId = "",
  refs,
  removed = [],
  change,
}) {
  const t = drawingText(actor.language),
    heading = useId(),
    [own, setOwn] = useState([]),
    [sheet, show] = useState(null),
    [leaving, leave] = useState(null),
    states = useStates(actor, refs ?? []),
    latest = useRef(null);
  latest.current = { refs, removed, own, change };
  const work = JSON.stringify([projectId, wbsCode, activityId, locationId]),
    loaded = useRef(refs ? work : "");
  // The drawings of the work, and again when the work of the record changes:
  // then the old ones go and the new ones come, and what was picked stays.
  useEffect(() => {
    if (!wbsCode && !activityId && !locationId) return;
    const control = new AbortController();
    const read = () =>
      navigator.onLine &&
      api(root + "/defaults", {
        query: { projectId, wbs: wbsCode, activityId, locationId },
        signal: control.signal,
      })
        .then((list) => {
          if (control.signal.aborted) return;
          const now = latest.current;
          setOwn(list);
          if (loaded.current === work) return;
          loaded.current = work;
          const gone = new Set(now.removed.map((x) => x.drawingId)),
            others = (now.refs ?? []).filter(
              (x) =>
                !now.own.some((o) => o.revisionId === x.revisionId) &&
                !list.some((o) => o.drawingId === x.drawingId),
            );
          now.change({
            refs: [...list.filter((x) => !gone.has(x.drawingId)), ...others],
            removed: now.removed,
          });
        })
        // Without signal the server attaches them when the record arrives.
        .catch(() => {});
    const timer = setTimeout(read, loaded.current ? 400 : 0);
    window.addEventListener("online", read);
    return () => {
      clearTimeout(timer);
      control.abort();
      window.removeEventListener("online", read);
    };
  }, [work]);
  const put = (next, off = removed) =>
      change({
        refs: next,
        // A drawing that is back is not removed any more.
        removed: off.filter((x) => !next.some((r) => r.drawingId === x.drawingId)),
      }),
    without = (x) => (refs ?? []).filter((r) => r.revisionId !== x.revisionId),
    fromWork = (x) => own.find((o) => o.drawingId === x.drawingId),
    remove = (x) => (fromWork(x) ? leave(x) : put(without(x)));
  // The sheet takes away what is no longer picked. A drawing of the work needs a
  // reason for that, so the person is asked.
  const use = (picked) => {
    show(null);
    const kept = own.filter(
      (o) =>
        (refs ?? []).some((r) => r.revisionId === o.revisionId) &&
        !picked.some((p) => p.drawingId === o.drawingId),
    );
    put([...picked, ...kept]);
    if (kept.length) leave(kept[0]);
  };
  return (
    <div className="drawField" role="group" aria-labelledby={heading}>
      <div className="drawBar">
        <b id={heading}>{t("Drawings")}</b>
        <button type="button" onClick={() => show({ q: "" })}>
          <Plus size={15} aria-hidden="true" />
          {t("Pick drawings")}
        </button>
      </div>
      {refs?.length ? (
        <DrawingRefChips
          actor={actor}
          refs={refs.map((x) => ({
            ...x,
            ...states.get(x.revisionId),
            title: x.title,
            from: fromWork(x)?.from ?? null,
          }))}
          remove={remove}
          replace={(x) => show({ q: x.drawingNo })}
        />
      ) : (
        <p className="drawNote">{t("No drawing yet")}</p>
      )}
      {removed.map((x) => {
        const d = own.find((o) => o.drawingId === x.drawingId);
        return (
          d && (
            <p className="drawNote" key={x.drawingId}>
              {d.drawingNo} · {t("Removed: {reason}", { reason: x.reason })}
            </p>
          )
        );
      })}
      {sheet &&
        beside(
          <PickSheet
            actor={actor}
            projectId={projectId}
            work={{ wbs: wbsCode, activityId, locationId }}
            refs={refs ?? []}
            first={sheet.q}
            use={use}
            close={() => show(null)}
          />,
        )}
      {leaving &&
        beside(
          <RemoveSheet
            actor={actor}
            drawing={leaving}
            close={() => leave(null)}
            done={(reason) => {
              leave(null);
              put(without(leaving), [
                ...removed.filter((x) => x.drawingId !== leaving.drawingId),
                { drawingId: leaving.drawingId, reason },
              ]);
            }}
          />,
        )}
    </div>
  );
}
