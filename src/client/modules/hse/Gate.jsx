// The gate of a site on the phone: one big button reads the card, and the answer
// fills the card under it, green for Allowed and red for Refused with every reason
// and the next step.
import { useEffect, useRef, useState } from "react";
import { Camera, CircleCheck, CircleX, ListChecks, ScanLine, ShieldAlert } from "lucide-react";
import { gatePath, gateResults, inductionPath, workersPath } from "../../../shared/hseWorkers";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { SiteQueue, useEntry } from "../site/deskParts";
import { answerFrom, cardCode, useGateList } from "./gateList";
import {
  CardField,
  CertificateChips,
  hour,
  medicalWords,
  momentWords,
  useCardCamera,
  useSite,
  Wait,
} from "./workerParts";
import { hseText } from "./words";
const percent = (bp) => (bp === null ? "—" : (bp % 100 ? (bp / 100).toFixed(2) : bp / 100) + " %");
const nameLine = (x) => [x.code, x.name].filter(Boolean).join(" · ");
export default function Gate({ actor, go, scope, hasPath }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t),
    { project } = site,
    [version, bump] = useState(0),
    { data, error } = useServerData(!!project, "hse/gate", "", { projectId: project }, String(version), true),
    [answer, show] = useState(null),
    { busy, save, error: failed } = useEntry(actor, t),
    can = !!data?.can.scan;
  useGateList(actor, project, can, version);
  useEffect(() => {
    const refresh = () => bump((n) => n + 1);
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useEffect(() => show(null), [project]);
  function read(text) {
    const code = cardCode(text),
      own = answerFrom(project, code),
      offline = !navigator.onLine;
    show(null);
    save(
      {
        path: "hse/gate/scan",
        method: "POST",
        // Every reading is a record of its own: a second card never takes its place.
        record: ["gate", project, code, Date.now()].join("/"),
        name: t("Card read at the gate") + " · " + code,
        projectId: project,
        body: { projectId: project, code, ...(offline && own && { shownResult: own.result }) },
      },
      ({ queued, result }) => show(queued ? { ...(own ?? { code, reasons: [], marks: [] }), waits: true } : result),
    );
  }
  const card = useCardCamera(read),
    top = useRef(null),
    // On the phone the answer stands first, where the eye is after the reading.
    told = answer && data && <Answer x={answer} day={data.day} t={t} />;
  useEffect(() => {
    if (answer && top.current) top.current.scrollTop = 0;
  }, [answer]);
  return (
    <div className="sitePage hseGate">
      <PageHeader
        title={t("Worker gate")}
        parent={t("Safety")}
        glyph={<ScanLine />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={site.select}
        primary={
          !phone && hasPath(workersPath) ? (
            <button type="button" className="siteView" onClick={() => go(workersPath, "All", "", project)}>
              {t("Workers and training")}
            </button>
          ) : null
        }
      />
      <SiteQueue actor={actor} project={project || "all"} />
      {!data ? (
        <Wait error={error ?? site.error} t={t} />
      ) : (
        <>
          <div className="siteScroll hseStack" ref={top}>
            {phone && told}
            <Counts data={data} t={t} />
            {can && (
              <section className="siteCard hseRead">
                <CardField receive={read} busy={busy} camera={!phone} press="Check" t={t} />
                {card.field}
                {card.error && <p role="alert">{t(card.error)}</p>}
                {failed}
              </section>
            )}
            {!phone && told}
            <div className="siteList hseTwo">
              <section className="siteCard" data-refused={data.refused.length}>
                <DeskSection title={t("Refused today")} icon={ShieldAlert} count={data.refused.length}>
                  {data.refused.length ? (
                    <ul className="siteRows">
                      {data.refused.map((x) => (
                        <Row key={x.id} x={{ ...x, result: "REFUSED" }} day={data.day} t={t} />
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote">{t("Nobody is refused today")}</p>
                  )}
                  {data.next && (
                    <div className="siteButtons">
                      <button
                        type="button"
                        disabled={!hasPath(inductionPath)}
                        onClick={() => go(inductionPath, "All", data.next.id, project)}
                      >
                        {t("Next induction")} {momentWords(data.next.at, data.day)}
                      </button>
                    </div>
                  )}
                </DeskSection>
              </section>
              <section className="siteCard" data-last={data.last.length}>
                <DeskSection title={t("Last cards")} icon={ListChecks} initial={!phone || !answer}>
                  {data.last.length ? (
                    <ul className="siteRows">
                      {data.last.map((x) => (
                        <Row key={x.id} x={x} day={data.day} t={t} />
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote">{t("No card was read today")}</p>
                  )}
                </DeskSection>
              </section>
            </div>
          </div>
          {phone && can && (
            <PhoneActionBar t={t}>
              <button type="button" className="primary" disabled={busy} onClick={card.open} data-path={gatePath}>
                <Camera size={20} aria-hidden="true" />
                {t("Scan")}
              </button>
            </PhoneActionBar>
          )}
        </>
      )}
    </div>
  );
}
const Counts = ({ data: { counts: c }, t }) => (
  <dl className="stats qaCounts hseCounts" aria-label={t("Gate today")}>
    {[
      ["scanned", "Cards read", c.scanned],
      ["allowed", "Allowed", c.allowed],
      ["refused", "Refused", c.refused],
      ["cover", "Induction cover", percent(c.coverBp)],
    ].map(([key, label, value]) => (
      <div key={key} data-count={key} data-tone={key === "refused" && c.refused ? "bad" : undefined}>
        <dt>{t(label)}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
// Why not, and what to do: "Induction not done, next induction 11:30 today".
const nextWords = (next, day, t) => next && t("Next induction") + " " + momentWords(next.at, day);
function Answer({ x, day, t }) {
  const { worker: w } = x,
    ok = x.result === "ALLOWED",
    Icon = ok ? CircleCheck : CircleX;
  if (!x.result)
    return (
      <section className="siteCard hseAnswer" role="status" data-result="WAITING">
        <h2>{x.code}</h2>
        <p>{t("No signal and no list on this phone. The card is kept and checked when there is signal.")}</p>
      </section>
    );
  return (
    <section className="siteCard hseAnswer" role="status" data-result={x.result}>
      <h2>
        <Icon size={26} aria-hidden="true" />
        <span>
          {t(gateResults[x.result])}
          <small>{w ? nameLine(w) : x.code}</small>
        </span>
      </h2>
      {w && <p>{[w.party ?? t("Our own worker"), t(w.trade)].join(" · ")}</p>}
      {(x.reasons.length > 0 || x.marks.length > 0) && (
        <ul className="hseReasons">
          {[...x.reasons, ...x.marks].map((r) => (
            <li key={r.code} data-reason={r.code}>
              <b>{t(r.words)}</b>
              {x.next && /INDUCTION/.test(r.code) && <span>{nextWords(x.next, day, t)}</span>}
            </li>
          ))}
        </ul>
      )}
      {w && (
        <p className="hseFacts">
          {w.inductedTo && (
            <span>
              {t("Induction to")} {fullDate(w.inductedTo)}
            </span>
          )}
          <span>
            {t("Medical")}: {medicalWords(w.medical, t)}
          </span>
          <CertificateChips list={w.certificates} t={t} />
        </p>
      )}
      {x.waits && (
        <p className="siteNote">
          {t("Answer of this phone, from the list of")} {hour(x.listAt)}.{" "}
          {t("It is checked again when there is signal.")}
        </p>
      )}
    </section>
  );
}
const Row = ({ x, day, t }) => (
  <li className="hseRow" data-worker={x.code} data-result={x.result}>
    <span>
      <b>{nameLine(x)}</b>
      <small>{[hour(x.at), x.party, x.trade && t(x.trade)].filter(Boolean).join(" · ")}</small>
      {x.reasons.length > 0 && (
        <small>{[...x.reasons.map((r) => t(r)), nextWords(x.next, day, t)].filter(Boolean).join(" · ")}</small>
      )}
      {x.marks?.length > 0 && <small>{x.marks.map((r) => t(r)).join(" · ")}</small>}
      {x.differs && <small>{t("The phone had answered otherwise")}</small>}
    </span>
    <span className="siteState" data-tone={x.result === "ALLOWED" ? "good" : "bad"}>
      {t(gateResults[x.result])}
    </span>
  </li>
);
