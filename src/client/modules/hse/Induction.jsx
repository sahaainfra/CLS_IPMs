// The safety induction of a site: when it is held and who comes, what is told in
// three languages with an own video, and the questions with the signature of each
// worker. A pass opens the gate.
import { useState } from "react";
import { BookOpen, CalendarClock, GraduationCap, Plus, Users } from "lucide-react";
import { bookingStates, inductionBlocks, inductionPath } from "../../../shared/hseWorkers";
import { fullDate } from "../../../shared/longDate";
import { languageNames } from "../../../shared/words/say";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, useSend } from "../qa/testParts";
import { ContentForm, ResultForm } from "./InductionForms";
import { CardField, hour, momentWords, Pages, useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const api = "hse/induction";
export default function Induction({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t),
    [version, bump] = useState(0),
    [page, turn] = useState(1),
    [doing, act] = useState(""),
    refresh = () => bump((n) => n + 1),
    done = () => {
      act("");
      refresh();
    },
    one = useServerData(!!route.id, "hse/induction-sessions/" + route.id, "", undefined, String(version), true),
    // The session says which site it is of; its content is read for that site.
    project = route.id ? (one.data?.projectId ?? "") : site.project,
    { data, error } = useServerData(!!project, api, "", { projectId: project, page }, String(version), true),
    plan = !route.id && data?.can.edit && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act("plan")}>
        <Plus size={16} aria-hidden="true" />
        {t("Plan an induction")}
      </button>
    );
  useTop(route.id);
  return (
    <div className="sitePage hseInduction">
      <PageHeader
        title={route.id && one.data ? t("Induction") + " " + hour(one.data.at) : t("Safety induction")}
        parent={t(route.id ? "Safety induction" : "Safety")}
        glyph={<GraduationCap />}
        t={t}
        back={() => (route.id ? go(inductionPath, "All", "", scope) : go("/home", "All", "", scope))}
        project={route.id ? null : site.select}
        primary={phone ? null : plan || null}
      />
      {route.id ? (
        one.data && data ? (
          <Session {...{ actor, data, refresh, t }} d={one.data} back={() => go(inductionPath, "All", "", project)} />
        ) : (
          <Wait error={one.error ?? error} t={t} />
        )
      ) : !data ? (
        <Wait error={error ?? site.error} t={t} />
      ) : (
        <>
          <div className="siteList hseTwo siteScroll">
            <section className="siteCard" data-sessions={data.total}>
              <DeskSection title={t("Times")} icon={CalendarClock} count={data.total}>
                {!data.sessions.length && <p className="siteNote">{t("No induction is planned")}</p>}
                <ul className="siteRows">
                  {data.sessions.map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        className="workRow sitePick deskRow"
                        data-session={hour(x.at)}
                        onClick={() => go(inductionPath, "All", x.id, project)}
                      >
                        <span>
                          <b>{momentWords(x.at, data.day)}</b>
                          <small>{[x.place, x.trainer].join(" · ")}</small>
                        </span>
                        <span className="siteState" data-tone={x.booked && x.booked === x.passed ? "good" : undefined}>
                          {t("Passed")} {x.passed}/{x.booked}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <Pages {...{ data, page, turn, t }} />
              </DeskSection>
            </section>
            <Content {...{ actor, data, project, refresh, t }} change={() => act("content")} />
          </div>
          {phone && plan && <PhoneActionBar t={t}>{plan}</PhoneActionBar>}
        </>
      )}
      {doing === "plan" && (
        <EntryForm
          title={t("Plan an induction")}
          t={t}
          close={() => act("")}
          done={done}
          save={(v, send) =>
            send("hse/induction-sessions", { projectId: project, at: `${v.day}T${v.time}:00+05:30`, place: v.place })
          }
        >
          <div className="sitePair">
            <label>
              {t("Date")}
              <input name="day" type="date" required min={data.day} defaultValue={data.day} />
            </label>
            <label>
              {t("Time")}
              <input name="time" type="time" required defaultValue={hour(Date.now())} />
            </label>
          </div>
          <label>
            {t("Place")}
            <input name="place" required maxLength={200} defaultValue={data.sessions[0]?.place ?? ""} />
          </label>
        </EntryForm>
      )}
      {doing === "content" && (
        <ContentForm {...{ project, t, done }} content={data.content} close={() => act("")} />
      )}
    </div>
  );
}
export const LanguageTabs = ({ language, choose, t }) => (
  <DeskTabs label={t("Language")}>
    {Object.entries(languageNames).map(([k, name]) => (
      <button key={k} type="button" lang={k} aria-pressed={language === k} data-language={k} onClick={() => choose(k)}>
        {name}
      </button>
    ))}
  </DeskTabs>
);
export const Told = ({ content, language, t }) => (
  <dl className="hseTold" lang={language}>
    {Object.entries(inductionBlocks).map(([k, title]) => (
      <div key={k}>
        <dt>{t(title)}</dt>
        <dd>{content.texts[language][k]}</dd>
      </div>
    ))}
  </dl>
);
export const Film = ({ content, t }) =>
  content.video && (
    <video className="hseFilm" controls playsInline preload="none" src={content.video.url} aria-label={t("Video of the site")} />
  );
// ---------- what is told ----------
function Content({ actor, data, project, change, refresh, t }) {
  const { content } = data,
    [language, choose] = useState(actor.language);
  return (
    <section className="siteCard" data-content={content?.revision}>
      <DeskSection title={t("What is told here")} icon={BookOpen}>
        {data.can.edit && (
          <div className="siteButtons">
            <button type="button" onClick={change}>
              {t(content ? "Change" : "Write the induction")}
            </button>
            {content && <FilmField {...{ actor, content, project, refresh, t }} />}
          </div>
        )}
        {!content ? (
          <p className="siteNote">{t("Nobody wrote the induction of this site yet. Until then no worker can pass it.")}</p>
        ) : (
          <>
            <LanguageTabs {...{ language, choose, t }} />
            <Told {...{ content, language, t }} />
            <Film {...{ content, t }} />
            <p className="siteNote">
              {[
                `${t("Questions")} ${content.questions.length}`,
                `${t("Pass mark")} ${content.passPercent} %`,
                `${t("Counts for days")} ${content.validDays}`,
                `${content.changedBy}, ${fullDate(content.changedOn)}`,
              ].join(" · ")}
            </p>
          </>
        )}
      </DeskSection>
    </section>
  );
}
// A short film, up to 15 MB, as the phone makes it.
function FilmField({ actor, content, project, refresh, t }) {
  const [state, set] = useState("");
  async function load(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.type !== "video/mp4" || file.size > 15 * 1024 * 1024) return set("Choose an MP4 video of up to 15 MB");
    set("The video is going up");
    try {
      await sendFile({
        file,
        owner: ownerKey(actor),
        key: crypto.randomUUID(),
        kind: "VIDEO",
        facts: { projectId: project, purpose: "OTHER", entityType: "hse_induction_contents", entityId: content.id },
      });
      set("");
      refresh();
    } catch {
      set("The file did not go up. Try again.");
    }
  }
  return (
    <>
      <label className="hseFilmPick">
        {t(content.video ? "Another video" : "Add a video")}
        <input type="file" accept="video/mp4" onChange={load} />
      </label>
      {state && <span role="status">{t(state)}</span>}
    </>
  );
}
// ---------- one time ----------
function Session({ actor, d, data, refresh, back, t }) {
  const [doing, act] = useState(null),
    [result, tell] = useState(null),
    { busy, run, error } = useSend(t),
    edit = data.can.edit && d.state === "PLANNED",
    done = (answer) => {
      act(null);
      tell(answer?.result ?? null);
      refresh();
    };
  return (
    <>
      {result && (
        <p className="siteCard siteNote" role="status" data-passed={result.passed}>
          {result.code}: {t(result.passed ? "Passed" : "Not passed")} · {result.score} % ({t("Pass mark")} {result.passPercent} %)
        </p>
      )}
      <section className="siteCard" data-detail={d.id}>
        <DeskSection title={t("Workers to induct")} icon={Users} count={d.workers.length}>
          <p className="siteNote">
            {momentWords(d.at, data.day)} · {d.place} · {t("Held by")} {d.trainer}
            {d.state === "CANCELLED" && " · " + t("Cancelled")}
            {!d.started && " · " + t("The questions open when it starts")}
          </p>
          {edit && !data.content && (
            <p className="siteWarn">{t("Write the induction of this site first")}</p>
          )}
          {edit && (
            <CardField
              press="Add"
              busy={busy}
              t={t}
              receive={(code) => run((send) => send(`hse/induction-sessions/${d.id}/workers`, { code }), refresh)}
            />
          )}
          {error}
          {!d.workers.length && <p className="siteNote">{t("Nobody is booked yet")}</p>}
          <ul className="siteRows">
            {d.workers.map((w) => (
              <li key={w.workerId} className="hseRow" data-worker={w.code}>
                <span>
                  <b>{[w.code, w.name].filter(Boolean).join(" · ")}</b>
                  <small>
                    {[
                      t(w.trade),
                      w.party ?? t("Our own worker"),
                      w.score !== null && w.score + " %",
                      w.validTo && t("Induction to") + " " + fullDate(w.validTo),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                {edit && data.content && d.started && w.state !== "PASSED" ? (
                  <button type="button" className="siteView" onClick={() => act(w)}>
                    {t(w.state === "FAILED" ? "Ask again" : "Induct")}
                  </button>
                ) : (
                  <span className="siteState" data-tone={{ PASSED: "good", FAILED: "bad" }[w.state]}>
                    {t(bookingStates[w.state])}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {edit && d.workers.every((w) => w.state === "BOOKED") && (
            <div className="siteButtons">
              <button type="button" onClick={() => act("cancel")}>
                {t("Cancel this induction")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {doing === "cancel" && (
        <EntryForm
          title={t("Cancel this induction")}
          t={t}
          close={() => act(null)}
          done={back}
          save={(v, send) => send(`hse/induction-sessions/${d.id}/cancel`, { version: d.version, reason: v.reason })}
        >
          <label>
            {t("Reason")}
            <textarea name="reason" required maxLength={300} />
          </label>
        </EntryForm>
      )}
      {doing && doing !== "cancel" && (
        <ResultForm {...{ actor, done, t }} session={d} worker={doing} content={data.content} close={() => act(null)} />
      )}
    </>
  );
}
