// The inspection at the work: the drawing on top, then the checklist line by line with
// values and photos, and the decision. Answers, values and photos are saved by
// themselves and wait on the phone without signal. The decision is made online only,
// at the site, and the server checks everything again.
import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, Image, ListChecks, MapPin, MessageSquare, Plus, Shapes } from "lucide-react";
import { rejectReasons } from "../../../shared/qa";
import { metresTo } from "../../../shared/distance";
import { api } from "../../platform/api/client";
import { position } from "../../platform/device/camera";
import { PhotoField } from "../../platform/forms/capture";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { SiteQueue, useEntry } from "../site/deskParts";
import { useEntries } from "../site/offline";
import { compareWith } from "../site/SiteQueue";
import { ExtraLineForm } from "./checklistForms";
import { HandOver, kilometres } from "./lookParts";
import {
  moment,
  Photos,
  purposeWords,
  registerPath,
  StateWord,
  timeLeft,
  useLargePhoto,
} from "./rfiParts";
import { lineText, qaText } from "./words";
import "./inspect.css";
const answers = { OK: "OK", NOT_OK: "Not OK", NA: "NA" },
  yesNo = { OK: "Yes", NOT_OK: "No" },
  nothing = { lines: {}, photos: [] },
  figure = (milli) => (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
// "12.5" as thousandths, or null while it is no number.
const milliOf = (text) => {
  const m = /^\s*(\d{1,9})(?:\.(\d{1,3}))?\s*$/.exec(text ?? "");
  return m ? Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0")) : null;
};
export default function Inspect({ actor, route, go }) {
  const t = qaText(actor.language),
    [version, bump] = useState(0),
    { data, error } = useServerData(
      !!route.id,
      registerPath.slice(1) + "/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    back = () => go(registerPath, "All", route.id, data?.projectId);
  useEffect(() => {
    // Without the braces its promise would be taken for the clean-up of the page.
    scrollTo(0, 0);
  }, []);
  return (
    <div className="sitePage lookPage" data-look={data?.reference}>
      <PageHeader
        title={data ? data.reference : t("Inspect")}
        parent={t("Inspect")}
        glyph={<ClipboardCheck />}
        t={t}
        back={back}
      />
      <SiteQueue actor={actor} project={data?.projectId} />
      {!data ? (
        error || !route.id ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : data.can.inspect ? (
        <Look key={data.id} {...{ actor, t, back }} d={data} refresh={() => bump((n) => n + 1)} />
      ) : (
        <section className="siteCard">
          <p className="siteNote" role="status">
            {t(
              data.finalizedAt || data.state === "WITNESS"
                ? "This request is decided already"
                : "This request is not with you",
            )}
          </p>
          <div className="siteButtons">
            <button type="button" onClick={back}>
              {t("Open")} {data.reference}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
// What the phone still holds for this inspection, after the page was opened again.
const fromEntry = (entry) => {
  const { rows = [], remark, elements } = entry.site.body,
    of = (row) => entry.site.photos.filter((p) => p.row === row);
  return {
    lines: Object.fromEntries(
      rows.map((r, i) => [
        r.key,
        {
          answer: r.answer,
          value: r.valueMilli === null || r.valueMilli === undefined ? "" : String(r.valueMilli / 1000),
          note: r.note ?? "",
          kept: r.photoIds ?? [],
          photos: of(i).map(({ row: _, ...p }) => p),
        },
      ]),
    ),
    photos: of(undefined),
    ...(remark !== undefined && { remark }),
    ...(elements && { elements }),
  };
};
function Look({ actor, d, t, back, refresh }) {
  const phone = usePhone(),
    [fresh, hold] = useState(null),
    // The answer of the last save is newer than the page until that is read again.
    form = fresh && fresh.version > (d.look.form?.version ?? 0) ? fresh : d.look.form,
    record = "look/" + d.id,
    { busy, save, error } = useEntry(actor, t),
    entry = useEntries(actor).find((x) => x.site.record === record),
    [edit, set] = useState(nothing),
    [changes, count] = useState(0),
    [sentAt, sent] = useState(0),
    [began, begin] = useState(null),
    [told, tell] = useState(""),
    [asked, ask] = useState(null),
    [adding, add] = useState(false),
    [online, connect] = useState(navigator.onLine),
    [place, locate] = useState(undefined),
    { look, large } = useLargePhoto(t),
    // What went into the queue of this phone: the entries and their lines.
    waiting = useRef(null),
    refused = useRef(false),
    started = !!form || !!began,
    dirty = changes > sentAt;
  useEffect(() => {
    const read = () => connect(navigator.onLine);
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener("cls-files-synced", refresh);
    return () => {
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      window.removeEventListener("cls-files-synced", refresh);
    };
  }, []);
  const where = async () => {
    const at = await position({ fresh: true }),
      here = at.lat === undefined ? null : { lat: at.lat / 1e6, lng: at.lng / 1e6 };
    locate(here);
    return here;
  };
  useEffect(() => {
    where();
  }, [online]);
  useEffect(() => {
    if (entry) {
      refused.current = !!entry.blocked && !entry.conflict;
      // The page was opened again while its entry still waits on this phone.
      if (!waiting.current) {
        const now = fromEntry(entry);
        waiting.current = { now, keys: Object.keys(now.lines) };
        set(now);
        begin(entry.site.body.startedAt ?? entry.site.madeAt);
      }
      return;
    }
    // It is with the server now, or the person took the version there. What was
    // refused stays on the page.
    if (waiting.current && !refused.current) {
      const { now, keys } = waiting.current;
      set((cur) => without(cur, now, keys));
      refresh();
    }
    waiting.current = null;
    refused.current = false;
  }, [entry?.key, entry?.blocked]);
  const lines = (form?.lines ?? d.checklist).map((l) => lineOf(l, edit.lines[l.key])),
    left = lines.filter((l) => !l.done).length,
    chosen = edit.elements ?? (form?.elements.length ? form.elements : d.look.open),
    remark = edit.remark ?? form?.remark ?? "",
    stripIds = form?.photoIds ?? [],
    photos =
      stripIds.length +
      edit.photos.length +
      lines.reduce((n, l) => n + l.kept.length + l.photos.length, 0),
    change = (more) => {
      set((now) => ({ ...now, ...(typeof more === "function" ? more(now) : more) }));
      count((n) => n + 1);
    },
    put = (l, more) =>
      change((now) => ({
        lines: {
          ...now.lines,
          [l.key]: {
            answer: l.answer,
            value: l.value,
            note: l.note ?? "",
            kept: l.kept,
            photos: l.photos,
            ...now.lines[l.key],
            ...more,
          },
        },
      }));
  // Lines that are not complete stay on the page until they are.
  function keep(first = null) {
    const now = edit,
      whole = lines.filter((l) => l.done && now.lines[l.key]);
    sent(changes);
    waiting.current = { now, keys: whole.map((l) => l.key) };
    save(
      {
        path: form ? "qa/inspections/" + form.id + "/answers" : registerPath.slice(1) + "/" + d.id + "/inspect",
        method: form ? "PUT" : "POST",
        record,
        name: d.reference + " · " + t("Checklist"),
        projectId: d.projectId,
        photos: [
          ...now.photos,
          ...whole.flatMap((l, row) => l.photos.map((p) => ({ ...p, row }))),
        ],
        body: {
          ...(form ? { version: form.version } : { startedAt: first ?? began, ...(place && { place }) }),
          ...(!first && {
            rows: whole.map((l) => ({
              key: l.key,
              answer: l.answer,
              valueMilli: l.valueMilli,
              note: l.note || undefined,
              photoIds: l.kept,
            })),
            photoIds: stripIds,
            ...(now.remark !== undefined && { remark: now.remark }),
            ...(now.elements && { elements: now.elements }),
          }),
        },
      },
      (answer) => {
        if (answer.result) {
          set((cur) => without(cur, now, whole.map((l) => l.key)));
          hold(answer.result);
          tell("Saved");
          refresh();
        } else tell(answer.queued ? "Saved on this phone. It goes when there is signal." : "");
      },
    );
  }
  // Every change goes out by itself, one after the other. While an older entry of
  // this phone is on its way the next one waits for it.
  const flushing = online && !!entry && !entry.blocked,
    latest = useRef({ go: false, keep });
  latest.current = { go: started && dirty && !busy, keep };
  useEffect(() => {
    if (!started || !dirty || busy || flushing || entry?.conflict) return;
    const wait = setTimeout(() => keep(), 700);
    return () => clearTimeout(wait);
  }, [changes, busy, flushing, form?.version, started]);
  useEffect(
    () => () => {
      if (latest.current.go) latest.current.keep();
    },
    [],
  );
  const start = () => {
    const at = new Date().toISOString();
    begin(at);
    keep(at);
  };
  // ---------- may it be decided ----------
  const { look: rules } = d,
    metres = metresTo(place ?? null, rules.site),
    fenced = rules.limitM > 0 && rules.site.length > 0,
    far = fenced && metres !== null && metres > rules.limitM,
    newer = rules.drawings.filter((x) => x.supersededAt),
    bad = lines.filter((l) => l.answer === "NOT_OK"),
    held = bad.some((l) => l.hold),
    stops = [
      !online && "Decide when online (protocol)",
      !started && "Start the inspection first",
      far && "You are too far from the site",
      fenced && place === null && "Switch on the location of the phone",
      started && left > 0 && t("Lines without an answer") + ": " + left,
      photos < rules.photosToDecide &&
        t("Photos") + ": " + photos + " / " + rules.photosToDecide,
      (dirty || busy || !!entry) && online && "Saving",
      // What the server refused is not part of the decision.
      !!error && !dirty && !busy && !entry && "Your changes are not saved.",
    ].filter(Boolean),
    free = !stops.length,
    can = {
      APPROVED: free && !bad.length && !newer.length,
      APPROVED_WITH_COMMENTS: free && !held && !newer.length,
      REJECTED: free,
    },
    act = (result, label, main) => (
      <button
        key={result}
        type="button"
        className={main ? "primary" : ""}
        disabled={!can[result]}
        data-decide={result}
        onClick={() => ask({ result, key: crypto.randomUUID() })}
      >
        {t(label)}
      </button>
    ),
    approve = act("APPROVED", "Approve", !bad.length),
    comments = act("APPROVED_WITH_COMMENTS", "With comments", bad.length > 0 && !held),
    reject = act("REJECTED", "Reject", held),
    startButton = (
      <button key="start" type="button" className="primary" disabled={busy} onClick={start}>
        {t("Start inspection")}
      </button>
    ),
    lookAgain = async () => {
      try {
        await api("qa/inspections/" + form.id + "/drawings", {
          method: "POST",
          body: { version: form.version },
        });
        set(nothing);
        tell("Answer every line again on the new drawing");
      } catch (e) {
        tell(e.message);
      }
      refresh();
    };
  return (
    <>
      <div className="siteScroll rfiGrid">
        <div className="siteList">
          <section className="siteCard">
            <div className="siteHead">
              <h3>
                {d.title}
                <small>
                  {d.location} · {purposeWords(d, t)}
                </small>
              </h3>
              <span className="siteState" data-tone={d.late ? "bad" : undefined}>
                {timeLeft(d.minutesPast, t)}
              </span>
            </div>
            <div className="lookDrawings">
              <DrawingRefChips refs={rules.drawings} actor={actor} />
            </div>
            {newer.length > 0 && (
              <div className="siteWarn" role="alert">
                {t("A new revision came")}:{" "}
                {newer.map((x) => x.drawingNo + " Rev " + x.inForce).join(", ")}
                {form && online && (
                  <div className="siteButtons">
                    <button type="button" onClick={lookAgain}>
                      {t("I look at the new drawing")}
                    </button>
                  </div>
                )}
              </div>
            )}
            <Distance {...{ t, place, metres, far, fenced, where }} />
            {!started && !phone && <div className="siteButtons">{startButton}</div>}
            {started && (
              <p className="siteNote" role="status" data-saved={!dirty && !busy && !entry && !error}>
                {t("Began")} {moment(form?.startedAt ?? began)}
                {told && " · " + t(told)}
              </p>
            )}
            {error}
          </section>
          {d.lines.some((l) => l.element) && (
            <Elements {...{ d, chosen, t }} disabled={!started} change={(elements) => change({ elements })} />
          )}
          <section className="siteCard">
            <DeskSection
              title={t("Checklist")}
              icon={ListChecks}
              summary={d.checklistNo}
              count={lines.length - left + " / " + lines.length}
            >
              <ol className="lookLines">
                {lines.map((l) => (
                  <Line key={l.key} {...{ l, t, actor, look }} projectId={d.projectId} photos={d.photos} disabled={!started} put={(more) => put(l, more)} />
                ))}
              </ol>
              {started && rules.canAdd && (
                <div className="siteButtons">
                  <button type="button" disabled={!form || !online || busy || dirty || !!entry} onClick={() => add(true)}>
                    <Plus size={16} aria-hidden="true" />
                    {t("Add a line")}
                  </button>
                </div>
              )}
            </DeskSection>
          </section>
        </div>
        <div className="siteList">
          <section className="siteCard" data-strip={stripIds.length + edit.photos.length}>
            <DeskSection title={t("Photos of the inspection")} icon={Image} count={photos + " / " + rules.photosToDecide}>
              <Photos ids={stripIds} photos={d.photos} look={look} t={t} />
              <div className="sitePhotoPick lookPhotos">
                {started && (
                  <PhotoField
                    label={t("Add photo")}
                    context={{ projectId: d.projectId, purpose: "PROGRESS" }}
                    language={actor.language}
                    receive={(p) => change((now) => ({ photos: [...now.photos, p] }))}
                  />
                )}
                {edit.photos.length > 0 && (
                  <span>
                    {t("On this phone")}: {edit.photos.length}
                  </span>
                )}
              </div>
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Remark")} icon={MessageSquare}>
              <div className="siteForm">
                <label>
                  {t("Remark of the inspection")}
                  <textarea
                    rows={2}
                    maxLength={1000}
                    disabled={!started}
                    value={remark}
                    onChange={(e) => change({ remark: e.target.value })}
                  />
                </label>
              </div>
            </DeskSection>
          </section>
          <section className="siteCard" data-ready={free}>
            <DeskSection title={t("Decision")} icon={ClipboardCheck} summary={chosen.join(", ")}>
              {stops.map((x) => (
                <p key={x} className="siteNote" role="note">
                  {t(x)}
                </p>
              ))}
              {newer.length > 0 && (
                <p className="siteNote">{t("Until you look at the new drawing you can only reject")}</p>
              )}
              {held && <p className="siteWarn">{t("A hold line is not OK: reject the request")}</p>}
              {!held && bad.length > 0 && (
                <p className="siteNote">{t("A line is not OK: approve with comments or reject")}</p>
              )}
              {free && !bad.length && (
                <p className="siteNote">{t("Every line is answered. The decision is yours.")}</p>
              )}
              <div className="siteButtons">
                {phone ? !held && !bad.length && comments : [approve, comments, reject]}
              </div>
            </DeskSection>
          </section>
          <HandOver {...{ d, refresh, t }} />
        </div>
      </div>
      {phone && (
        <PhoneActionBar t={t} note={started && !online ? t("Decide when online (protocol)") : null}>
          {started ? [bad.length && !held ? comments : approve, reject] : startButton}
        </PhoneActionBar>
      )}
      {asked && (
        <Decide
          version={Math.max(d.version, form?.requestVersion ?? 0)}
          {...{ d, t, asked, chosen, remark, photos, metres, where }}
          close={() => ask(null)}
          done={back}
          refresh={refresh}
        />
      )}
      {adding && form && (
        <ExtraLineForm
          t={t}
          inspection={form}
          close={() => add(false)}
          done={() => {
            add(false);
            refresh();
          }}
        />
      )}
      {large}
    </>
  );
}
// Takes out what was sent, and keeps what was entered after it.
function without(now, sent, keys) {
  const { remark, elements, ...rest } = now;
  return {
    ...rest,
    lines: Object.fromEntries(
      Object.entries(now.lines).filter(([k, v]) => !(keys.includes(k) && sent.lines[k] === v)),
    ),
    photos: now.photos.filter((p) => !sent.photos.includes(p)),
    ...(remark !== undefined && remark !== sent.remark && { remark }),
    ...(elements && elements !== sent.elements && { elements }),
  };
}
// One line of the checklist with what the page holds over what the server has. The
// server marks the value against the limit again.
function lineOf(l, mine) {
  const value = mine?.value ?? (l.valueMilli === null || l.valueMilli === undefined ? "" : String(l.valueMilli / 1000)),
    number = l.kind === "VALUE" ? milliOf(value) : null,
    asked = mine ? mine.answer : (l.answer ?? null),
    outside =
      number !== null &&
      ((l.least !== null && l.least !== undefined && number < l.least) ||
        (l.most !== null && l.most !== undefined && number > l.most)),
    answer = asked === "NA" ? "NA" : outside ? "NOT_OK" : (asked ?? (number !== null ? "OK" : null)),
    kept = mine?.kept ?? l.photoIds ?? [],
    photos = mine?.photos ?? [],
    shots = kept.length + photos.length,
    needsPhoto = answer === "NOT_OK" || (l.photo && answer !== "NA" && !!answer);
  return {
    ...l,
    value,
    valueMilli: answer === "NA" ? null : number,
    outside,
    answer,
    note: mine?.note ?? l.note,
    kept,
    photos,
    shots,
    missing: !answer
      ? null
      : l.kind === "VALUE" && answer !== "NA" && number === null
        ? "Enter the value"
        : needsPhoto && !shots
          ? "Add a photo"
          : null,
    get done() {
      return !!this.answer && !this.missing;
    },
  };
}
const limits = (l, t) =>
  l.kind === "VALUE"
    ? [
        l.least !== null && l.least !== undefined && t("At least") + " " + figure(l.least) + " " + l.unit,
        l.most !== null && l.most !== undefined && t("At most") + " " + figure(l.most) + " " + l.unit,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
function Line({ l, t, actor, projectId, photos, look, disabled, put }) {
  return (
    <li data-check={l.key} data-answer={l.answer ?? ""}>
      <p>
        <b>{lineText(l, t)}</b>
        <small>
          {[l.hold && t("Hold line"), l.photo && t("Photo needed"), limits(l, t)]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </p>
      <div className="lookAnswer">
        {l.kind === "VALUE" && (
          <label className="lookValue" data-bad={l.outside || undefined}>
            <input
              inputMode="decimal"
              aria-label={t("Value") + " · " + lineText(l, t)}
              aria-invalid={l.outside}
              disabled={disabled || l.answer === "NA"}
              value={l.value}
              onChange={(e) => put({ value: e.target.value, answer: l.answer === "NA" ? null : (l.answer === "NOT_OK" && l.outside ? null : l.answer) })}
            />
            {l.unit}
          </label>
        )}
        <div className="lookPick" role="group" aria-label={lineText(l, t)}>
          {Object.entries(answers)
            .filter(([k]) => k !== "NA" || !l.hold)
            .map(([k, word]) => (
              <button
                key={k}
                type="button"
                data-pick={k}
                aria-pressed={l.answer === k}
                disabled={disabled || (k === "OK" && l.outside)}
                onClick={() => put({ answer: k })}
              >
                {t((l.kind === "YES_NO" && yesNo[k]) || word)}
              </button>
            ))}
        </div>
        {!disabled && (
          <span className="lookPhoto" data-shots={l.shots}>
            <PhotoField
              label={t("Photo")}
              context={{ projectId, purpose: "PROGRESS" }}
              language={actor.language}
              receive={(p) => put({ photos: [...l.photos, p] })}
            />
            {l.shots > 0 && <small>{l.shots}</small>}
          </span>
        )}
      </div>
      {l.missing && (
        <p className="siteGap" role="note">
          {t(l.missing)}
        </p>
      )}
      {(l.answer === "NOT_OK" || l.note) && (
        <input
          className="lookNote"
          maxLength={500}
          placeholder={t("What is wrong")}
          aria-label={t("What is wrong") + " · " + lineText(l, t)}
          disabled={disabled}
          value={l.note ?? ""}
          onChange={(e) => put({ note: e.target.value })}
        />
      )}
      <Photos ids={l.kept} photos={photos} look={look} t={t} />
    </li>
  );
}
const lineWords = { OPEN: "Waiting", CLEARED: "Cleared", REJECTED: "Rejected", RETAKEN: "Asked again" };
// One decision for all elements, or for those that are chosen. The rest waits.
function Elements({ d, chosen, disabled, change, t }) {
  const open = d.look.open,
    decided = d.lines.filter((l) => !open.includes(l.element));
  return (
    <section className="siteCard" data-chosen={chosen.length}>
      <DeskSection
        title={t("Elements")}
        icon={Shapes}
        count={chosen.length + " / " + d.lines.length}
      >
        {open.length > 1 && <p className="siteNote">{t("Choose which ones you decide now")}</p>}
        <div className="siteElements" role="group" aria-label={t("Elements")}>
          {open.map((e) => (
            <button
              key={e}
              type="button"
              data-element={e}
              aria-pressed={chosen.includes(e)}
              disabled={disabled || open.length === 1 || (chosen.length === 1 && chosen[0] === e)}
              onClick={() =>
                change(open.filter((x) => (x === e ? !chosen.includes(e) : chosen.includes(x))))
              }
            >
              {e}
            </button>
          ))}
        </div>
        {decided.length > 0 && (
          <ul className="siteChanges">
            {decided.map((l) => (
              <li key={l.element}>
                <b>{l.element}</b>
                <StateWord
                  state={l.state}
                  word={l.state === "OPEN" ? "Waiting for the client's witness" : lineWords[l.state]}
                  t={t}
                />
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
function Distance({ t, place, metres, far, fenced, where }) {
  return (
    <p className="lookPlace" data-far={far} data-metres={metres}>
      <MapPin size={15} aria-hidden="true" />
      <span data-tone={far || (fenced && place === null) ? "bad" : "good"}>
        {place === undefined
          ? t("Finding the place")
          : metres === null
            ? t(fenced ? "Switch on the location of the phone" : "The site has no place on the map")
            : far
              ? kilometres(metres) + " " + t("from site")
              : t("At site") + " · " + kilometres(metres)}
      </span>
      <button type="button" onClick={where}>
        {t("Check again")}
      </button>
    </p>
  );
}
const titles = {
  APPROVED: "Approve",
  APPROVED_WITH_COMMENTS: "Approve with comments",
  REJECTED: "Reject",
};
function Decide({ d, t, version, asked, chosen, remark, photos, metres, where, close, done, refresh }) {
  const [words, write] = useState(remark),
    [reason, choose] = useState(""),
    [next, pick] = useState(""),
    [correction, correct] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    no = asked.result === "REJECTED",
    asks = no && d.look.hold && d.look.onReject === "ASK";
  async function send(e) {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      const place = await where(),
        part = chosen.length < d.look.open.length;
      await api(registerPath.slice(1) + "/" + d.id + "/decide", {
        method: "POST",
        key: asked.key,
        body: {
          version,
          result: asked.result,
          ...(d.look.open.length > 0 && { elements: chosen }),
          remark: words.trim() || undefined,
          ...(no && { reasonCode: reason }),
          ...(asks && { next, ...(next === "CORRECTED" && { correction }) }),
          ...(place && { place }),
        },
      });
      close();
      if (part) refresh();
      else done();
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={titles[asked.result]} close={close} t={t}>
      <form className="siteForm lookDecide" onSubmit={send}>
        <p className="siteNote">
          {[
            d.reference,
            chosen.join(", ") || d.location,
            t("Photos") + " " + photos,
            metres !== null && t("At site") + " · " + kilometres(metres),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {no && (
          <label>
            {t("Reason")}
            <select required value={reason} onChange={(e) => choose(e.target.value)}>
              <option value="" disabled>
                {t("Choose")}
              </option>
              {Object.entries(rejectReasons).map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Remark of the inspection")}
          <textarea
            rows={3}
            maxLength={1000}
            required={asked.result !== "APPROVED"}
            value={words}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        {asks && (
          <fieldset className="rfiPurposes">
            <legend>{t("What follows")}</legend>
            {Object.entries({
              NCR: ["Raise NCR", "Filled from this request: the work, the drawings, the place and whose work it is"],
              CORRECTED: ["Corrected at once", "Fixed before the next step. A re-inspection is asked for"],
            }).map(([k, [name, about]]) => (
              <label key={k}>
                <input type="radio" name="next" required checked={next === k} onChange={() => pick(k)} />
                <span>
                  <b>{t(name)}</b>
                  <small>{t(about)}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {next === "CORRECTED" && (
          <label>
            {t("What is corrected")}
            <textarea
              rows={2}
              required
              minLength={10}
              maxLength={500}
              value={correction}
              onChange={(e) => correct(e.target.value)}
            />
          </label>
        )}
        {no && d.look.hold && d.look.onReject === "ALWAYS" && (
          <p className="siteNote">{t("An NCR is raised from this request")}</p>
        )}
        {error && <p role="alert">{t(error)}</p>}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(titles[asked.result])}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
const told = (list, t) =>
  (list ?? []).map((l) => l.key + " " + (l.answer ? t(answers[l.answer]) : "—")).join(", ") || "—";
compareWith("qa/inspections", (mine, now, t) => [
  [t("Checklist"), told(mine.rows, t), told(now.lines, t)],
  [t("Remark"), mine.remark || "—", now.remark || "—"],
]);
