// One inspection on the phone, line by line: Yes, No or Not applicable, a value with
// its limit, a photo. A No shows the observation, filled in, and raises it with the
// inspection in one step. Everything waits on the phone when there is no signal.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ListChecks, MessageSquare, TriangleAlert } from "lucide-react";
import { inLimits, lineAnswers } from "../../../shared/hseChecks";
import { PhotoField } from "../../platform/forms/capture";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { lineText } from "../qa/words";
import { useEntry } from "../site/deskParts";
import { limitWords, milliOf, newObservation, ObservationFields, observationBody, place } from "./checkParts";
const empty = { answer: null, value: "", note: "", photos: [] };
// An inspection that was left half-way is there again while the app is open.
const drafts = new Map();
export function InspectLines({ actor, form, schedule, thing, project, done, again, t }) {
  const phone = usePhone(),
    id = [actor.userId, project, schedule.code, thing?.id].join("/"),
    [draft, keep] = useState(() => drafts.get(id) ?? { at: 0, startedAt: new Date().toISOString(), answers: {}, remark: "" }),
    { busy, save, error } = useEntry(actor, t),
    top = useRef(null),
    lines = schedule.lines,
    change = (more) => {
      const next = { ...draft, ...more };
      drafts.set(id, next);
      keep(next);
    },
    of = (l) => draft.answers[l.key] ?? empty,
    // The value decides by itself: outside its limit it is a No.
    resultOf = (l) => {
      const a = of(l),
        milli = l.kind === "VALUE" ? milliOf(a.value) : null;
      return a.answer === "YES" && milli !== null && !inLimits(l, milli) ? "NO" : a.answer;
    },
    missing = (l) => {
      const a = of(l),
        r = resultOf(l);
      return !r
        ? "Not answered"
        : l.kind === "VALUE" && r !== "NA" && milliOf(a.value) === null
          ? "Enter the value"
          : l.kind === "PHOTO" && r === "YES" && !a.photos.length
            ? "Add a photo"
            : null;
    },
    left = lines.filter(missing).length,
    at = Math.min(draft.at, lines.length),
    line = lines[at] ?? null,
    go = (n) => change({ at: n }),
    put = (l, more, next = at) => change({ at: next, answers: { ...draft.answers, [l.key]: { ...of(l), ...more } } }),
    title = t(schedule.title) + (thing ? " · " + thing.tag : "");
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest" });
  }, [at]);
  function press(answer) {
    const a = of(line),
      milli = line.kind === "VALUE" ? milliOf(a.value) : null,
      no = answer === "NO" || (answer === "YES" && milli !== null && !inLimits(line, milli)),
      waits =
        (line.kind === "VALUE" && answer !== "NA" && milli === null) || (line.kind === "PHOTO" && answer === "YES" && !a.photos.length);
    put(
      line,
      {
        answer,
        raise: no
          ? (a.raise ??
            newObservation({
              finding: lineText(line, t) + (line.facts.length ? ": " + line.facts.map((f) => f.tag).join(", ") : ""),
              location: thing?.location ?? line.facts[0]?.location ?? "",
              severity: line.stop ? "CRITICAL" : "MEDIUM",
              subcontractorId: thing?.subcontractorId ?? undefined,
            }))
          : undefined,
        raises: no ? (a.raises ?? true) : undefined,
      },
      no || waits ? at : at + 1,
    );
  }
  const faulty = lines.find((l) => resultOf(l) === "NO" && of(l).raises && !(of(l).raise.location && of(l).raise.finding));
  async function send() {
    const here = await place(),
      now = new Date().toISOString(),
      path = schedule.subject === "SCAFFOLD" ? `hse/scaffolds/${thing.id}/inspect` : "hse/inspections";
    save(
      {
        path,
        method: "POST",
        record: "check/" + id + "/" + draft.startedAt,
        name: title,
        projectId: project,
        photos: lines.flatMap((l, row) => of(l).photos.map((p) => ({ ...p, row }))),
        body: {
          projectId: project,
          type: schedule.code,
          ...(thing && { thingId: thing.id }),
          listVersion: schedule.version,
          startedAt: draft.startedAt,
          ...(here && { place: here }),
          remark: draft.remark || undefined,
          rows: lines.map((l) => {
            const a = of(l),
              r = resultOf(l);
            return {
              key: l.key,
              answer: r,
              ...(l.kind === "VALUE" && r !== "NA" && { valueMilli: milliOf(a.value) }),
              note: a.note || undefined,
              ...(r === "NO" && a.raises && { observation: observationBody(a.raise, now) }),
            };
          }),
        },
      },
      (answer) => {
        drafts.delete(id);
        done(answer);
      },
    );
  }
  const answeredNo = line && resultOf(line) === "NO" && !missing(line),
    buttons = line && [
      <button key="NO" type="button" data-pick="NO" aria-pressed={resultOf(line) === "NO"} onClick={() => press("NO")}>
        {t(lineAnswers.NO)}
      </button>,
      <button key="YES" type="button" className={answeredNo ? "" : "primary"} data-pick="YES" aria-pressed={resultOf(line) === "YES"} onClick={() => press("YES")}>
        {t(line.kind === "VALUE" ? "Take the value" : line.kind === "PHOTO" ? "Photo taken" : lineAnswers.YES)}
      </button>,
    ],
    next = line && (
      <button key="next" type="button" className="primary" onClick={() => go(at + 1)}>
        {t(at + 1 < lines.length ? "Next line" : "To the end")}
      </button>
    ),
    saves = (
      <button key="save" type="button" className="primary" disabled={busy || left > 0 || !!faulty} onClick={send}>
        {t("Save the inspection")}
      </button>
    ),
    // After a No the observation stands on the page; then the next line.
    main = !line ? [saves] : answeredNo ? [buttons[1], next] : buttons;
  return (
    <>
    <div className="siteScroll checkWalk" ref={top}>
      <div className="siteList">
        {line ? (
          <Line key={line.key} {...{ actor, form, line, project, t, at }} a={of(line)} count={lines.length} result={resultOf(line)} missing={missing(line)} put={(more) => put(line, more)}>
            <div className="siteButtons checkPick">
              <button type="button" data-pick="NA" aria-pressed={resultOf(line) === "NA"} onClick={() => press("NA")}>
                {t(lineAnswers.NA)}
              </button>
              {!phone && main}
            </div>
          </Line>
        ) : (
          <section className="siteCard" data-left={left}>
            <DeskSection title={t("Save the inspection")} icon={MessageSquare}>
              {left > 0 && (
                <p className="siteWarn" role="note">
                  {t("Lines without an answer")}: {left}
                </p>
              )}
              {faulty && (
                <p className="siteWarn" role="note">
                  {t("Write the place and what you saw")}: {lineText(faulty, t)}
                </p>
              )}
              <div className="siteForm">
                <label>
                  {t("Remark")}
                  <textarea rows={2} maxLength={500} value={draft.remark} onChange={(e) => change({ remark: e.target.value })} />
                </label>
              </div>
              {!phone && <div className="siteButtons">{saves}</div>}
            </DeskSection>
          </section>
        )}
        {error && (
          <div className="siteCard">
            {error}
            <div className="siteButtons">
              <button type="button" onClick={again}>
                {t("Read the lines again")}
              </button>
            </div>
          </div>
        )}
        <div className="checkSteps">
          <button type="button" aria-label={t("Line before")} disabled={at === 0} onClick={() => go(at - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <progress max={lines.length} value={lines.length - left} aria-label={t("Answered")} />
          <span>
            {lines.length - left} / {lines.length}
          </span>
          <button type="button" aria-label={t("Line after")} disabled={!line} onClick={() => go(at + 1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {(!phone || !line) && (
        <section className="siteCard">
          <DeskSection title={t("Lines")} icon={ListChecks} count={lines.length - left + " / " + lines.length}>
            <ol className="siteRows checkLines">
              {lines.map((l, i) => (
                <li key={l.key}>
                  <button type="button" className="workRow sitePick deskRow" data-line={l.key} aria-current={i === at ? "step" : undefined} onClick={() => go(i)}>
                    <span>
                      <b>{lineText(l, t)}</b>
                      {of(l).answer && missing(l) && <small className="siteGap">{t(missing(l))}</small>}
                    </span>
                    <AnswerWord answer={resultOf(l)} t={t} />
                  </button>
                </li>
              ))}
            </ol>
          </DeskSection>
        </section>
      )}
    </div>
    {/* The bar stands beside the page that scrolls, never over its last row. */}
    {phone && <PhoneActionBar t={t}>{main}</PhoneActionBar>}
    </>
  );
}
export const AnswerWord = ({ answer, t }) =>
  answer && (
    <span className="siteState" data-answer={answer} data-tone={answer === "NO" ? "bad" : answer === "YES" ? "good" : undefined}>
      {t(lineAnswers[answer])}
    </span>
  );
function Line({ actor, form, line, project, t, at, a, count, result, missing, put, children }) {
  return (
    <>
      <section className="siteCard checkLine" data-check={line.key} data-answer={result ?? ""}>
        <p className="siteNote">
          {t("Line")} {at + 1} / {count}
          {line.stop && <b> · {t("Must be in place")}</b>}
        </p>
        <h2>{lineText(line, t)}</h2>
        {line.facts.map((f) => (
          <p key={f.tag} className="siteWarn" data-fact={f.tag}>
            <b>{f.tag}</b> · {f.location}: {t(f.why)}
          </p>
        ))}
        {line.kind === "VALUE" && (
          <label className="checkValue">
            <span>{limitWords(line, t)}</span>
            <input
              inputMode="decimal"
              aria-label={t("Value") + " · " + lineText(line, t)}
              value={a.value}
              onChange={(e) => put({ value: e.target.value, answer: null, raise: undefined, raises: undefined })}
            />
            {line.unit}
          </label>
        )}
        <div className="sitePhotoPick checkPhoto" data-shots={a.photos.length}>
          <PhotoField
            label={t("Photo")}
            context={{ projectId: project, purpose: "PROGRESS" }}
            language={actor.language}
            receive={(p) => put({ photos: [...a.photos, p] })}
          />
          {a.photos.length > 0 && (
            <span>
              {t("Photos")} {a.photos.length}
              <button type="button" onClick={() => put({ photos: [] })}>
                {t("Clear")}
              </button>
            </span>
          )}
        </div>
        {result && missing && (
          <p className="siteGap siteNote" role="note">
            {t(missing)}
          </p>
        )}
        {children}
      </section>
      {result === "NO" && a.raise && (
        <section className="siteCard checkRaise" data-raise={!!a.raises}>
          <DeskSection title={t("Raise observation")} icon={TriangleAlert}>
            <div className="siteForm">
              <label className="qaCheck">
                <input type="checkbox" checked={a.raises} onChange={(e) => put({ raises: e.target.checked })} />
                {t("Raise an observation with this inspection")}
              </label>
              {a.raises ? (
                <ObservationFields form={form} v={a.raise} set={(raise) => put({ raise })} t={t} brief />
              ) : (
                <label>
                  {t("What is wrong")}
                  <input maxLength={500} value={a.note} onChange={(e) => put({ note: e.target.value })} />
                </label>
              )}
            </div>
          </DeskSection>
        </section>
      )}
    </>
  );
}
