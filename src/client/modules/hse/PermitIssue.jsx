// The Safety Engineer issues a permit at the place, line by line: Yes, No or Not
// applicable, a value with its limit, the photos, the gas test and the isolations. No on a
// line that must be in place leaves only the refusal with its reason. Online only.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FlaskConical, Images, ListChecks, Lock, ShieldAlert } from "lucide-react";
import { lineAnswers } from "../../../shared/hseChecks";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { FilePick, uploadAll, useSend } from "../qa/testParts";
import { lineText } from "../qa/words";
import { limitWords, milliOf, place } from "./checkParts";
import { AnswerWord } from "./InspectLines";
import { GasFields, gasOf, RefuseForm } from "./permitForms";
import { OfflineNote, useOnline } from "./permitParts";
import { MoreRows } from "./riskParts";
const inside = (l, milli) => (l.least === null || l.least === undefined || milli >= l.least) && (l.most === null || l.most === undefined || milli <= l.most);
// What was answered is there again while the app is open.
const drafts = new Map();
export default function PermitIssue({ actor, d, done, t }) {
  const phone = usePhone(),
    online = useOnline(),
    id = actor.userId + "/" + d.id,
    [draft, keep] = useState(() => drafts.get(id) ?? { at: 0, answers: {}, values: {}, files: [], isolations: d.isolations.map((x) => ({ key: x.lock, ...x })), ppe: false }),
    [refusing, refuse] = useState(false),
    { busy, run, error } = useSend(t),
    top = useRef(null),
    look = useServerData(true, `hse/permits/${d.id}/check`, "", undefined, String(d.version), true).data,
    change = (more) => {
      const next = { ...draft, ...more };
      drafts.set(id, next);
      keep(next);
    },
    { lines } = d,
    of = (l) => {
      if (l.kind !== "VALUE") return draft.answers[l.key] ?? null;
      const milli = milliOf(draft.values[l.key]);
      return milli === null ? null : inside(l, milli) ? "YES" : "NO";
    },
    left = lines.filter((l) => !of(l)).length,
    stopped = lines.find((l) => l.stop && of(l) === "NO"),
    at = Math.min(draft.at, lines.length),
    line = lines[at] ?? null,
    go = (n) => change({ at: n }),
    // A No on a line that must be in place stays on the page; the others go on.
    press = (answer) => change({ answers: { ...draft.answers, [line.key]: answer }, at: answer === "NO" && line.stop ? at : at + 1 });
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest" });
  }, [at]);
  const send = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    run(
      async (post) => {
        const photoIds = await uploadAll(actor, draft.files),
          here = await place();
        return post(`hse/permits/${d.id}/issue`, {
          version: d.version,
          answers: Object.fromEntries(lines.map((l) => [l.key, l.kind === "VALUE" ? { valueMilli: milliOf(draft.values[l.key]) } : { YES: true, NO: false, NA: "NA" }[of(l)]])),
          photoIds,
          ...(here && { place: here }),
          ...(d.gasTest && { gasTest: gasOf(v) }),
          ...(d.isolation && { isolations: draft.isolations.map(({ point, lock }) => ({ point, lock })) }),
          remark: v.remark || undefined,
        });
      },
      () => {
        drafts.delete(id);
        done();
      },
    );
  };
  const no = (
      <button key="NO" type="button" data-pick="NO" aria-pressed={line && of(line) === "NO"} onClick={() => press("NO")}>
        {t(lineAnswers.NO)}
      </button>
    ),
    yes = (
      <button key="YES" type="button" className="primary" data-pick="YES" aria-pressed={line && of(line) === "YES"} onClick={() => press("YES")}>
        {t(lineAnswers.YES)}
      </button>
    ),
    next = (
      <button key="next" type="button" className="primary" disabled={line && !of(line)} onClick={() => go(at + 1)}>
        {t(at + 1 < lines.length ? "Next line" : "To the end")}
      </button>
    ),
    refusal = (
      <button key="refuse" type="button" className={stopped ? "primary" : undefined} disabled={!online} onClick={() => refuse(true)}>
        {t("Refuse")}
      </button>
    ),
    issue = (
      <button key="issue" form="permit-issue" className="primary" disabled={busy || left > 0 || !online || !draft.ppe}>
        {t("Issue")}
      </button>
    ),
    buttons = !line ? (stopped ? [refusal] : [issue, refusal]) : stopped === line ? [refusal, no, yes].slice(0, line.kind === "VALUE" ? 1 : 3) : line.kind === "VALUE" ? [next] : [no, yes];
  return (
    <>
      <div className="siteScroll checkWalk" ref={top}>
        <div className="siteList">
          {!online && <OfflineNote t={t} />}
          {(look?.faults.length > 0 || look?.workers.length > 0) && (
            <section className="siteCard" data-faults={look.faults.length + look.workers.length}>
              <DeskSection title={t("In the way of the next step")} icon={ShieldAlert} count={look.faults.length + look.workers.length}>
                <ul className="siteRows">
                  {[...look.faults, ...look.workers.map((w) => `${w.code}: ${w.reasons[0]}`)].map((x) => (
                    <li key={x} className="hseRow siteGap">
                      {t(x)}
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
          {line ? (
            <section className="siteCard checkLine" data-check={line.key} data-answer={of(line) ?? ""}>
              <p className="siteNote">
                {t("Line")} {at + 1} / {lines.length}
                {line.stop && <b> · {t("Must be in place")}</b>}
              </p>
              <h2>{lineText(line, t)}</h2>
              {line.kind === "VALUE" && (
                <label className="checkValue">
                  <span>{limitWords(line, t)}</span>
                  <input inputMode="decimal" aria-label={t("Value")} value={draft.values[line.key] ?? ""} onChange={(e) => change({ values: { ...draft.values, [line.key]: e.target.value } })} />
                  {line.unit}
                </label>
              )}
              {stopped === line && (
                <p className="siteWarn" role="note">
                  {t("This line must be in place. Without it the permit is refused.")}
                </p>
              )}
              <div className="siteButtons checkPick">
                {!line.stop && line.kind !== "VALUE" && (
                  <button type="button" data-pick="NA" aria-pressed={of(line) === "NA"} onClick={() => press("NA")}>
                    {t(lineAnswers.NA)}
                  </button>
                )}
                {!phone && buttons}
              </div>
            </section>
          ) : (
            <form id="permit-issue" className="siteList" onSubmit={send}>
              {left > 0 && (
                <p className="siteWarn" role="note">
                  {t("Lines without an answer")}: {left}
                </p>
              )}
              <section className="siteCard" data-photos={draft.files.length}>
                <DeskSection title={t("Photos at the place")} icon={Images} count={draft.files.length}>
                  <FilePick {...{ actor, t }} projectId={d.projectId} files={draft.files} change={(files) => change({ files })} label="Photos at the place" />
                </DeskSection>
              </section>
              {d.gasTest && (
                <section className="siteCard">
                  <DeskSection title={t("Gas test")} icon={FlaskConical}>
                    <div className="siteForm">
                      <GasFields t={t} />
                    </div>
                  </DeskSection>
                </section>
              )}
              {d.isolation && (
                <section className="siteCard">
                  <DeskSection title={t("Isolations")} icon={Lock} count={draft.isolations.length}>
                    <div className="siteForm">
                      <MoreRows rows={draft.isolations} change={(isolations) => change({ isolations })} empty={{ point: "", lock: "" }} add="Add an isolation" legend="Points that are locked" t={t}>
                        {(x, set) => (
                          <div className="sitePair">
                            <label>
                              {t("Point")}
                              <input required maxLength={200} value={x.point} onChange={(e) => set({ point: e.target.value })} />
                            </label>
                            <label>
                              {t("Lock number")}
                              <input required maxLength={60} value={x.lock} onChange={(e) => set({ lock: e.target.value })} />
                            </label>
                          </div>
                        )}
                      </MoreRows>
                    </div>
                  </DeskSection>
                </section>
              )}
              <section className="siteCard">
                <div className="siteForm permitEnd">
                  <label className="qaCheck">
                    <input type="checkbox" checked={draft.ppe} onChange={(e) => change({ ppe: e.target.checked })} />
                    {t("The workers wear this PPE")}: {d.ppe.map((x) => t(x)).join(", ")}
                  </label>
                  <label>
                    {t("Remark")}
                    <textarea name="remark" rows={2} maxLength={500} />
                  </label>
                </div>
                {error}
                {!phone && <div className="siteButtons">{buttons}</div>}
              </section>
            </form>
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
                      </span>
                      <AnswerWord answer={of(l)} t={t} />
                    </button>
                  </li>
                ))}
              </ol>
            </DeskSection>
          </section>
        )}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {refusing && (
        <RefuseForm
          {...{ actor, d, t }}
          words={stopped ? `${lineText(stopped, t)}: ${t("not in place")}` : ""}
          files={draft.files}
          close={() => refuse(false)}
          done={() => {
            drafts.delete(id);
            done();
          }}
        />
      )}
    </>
  );
}
