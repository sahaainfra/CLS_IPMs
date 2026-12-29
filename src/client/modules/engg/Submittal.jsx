import { useState } from "react";
import {
  CalendarDays,
  ClipboardCheck,
  DraftingCompass,
  FileText,
  ListChecks,
  MessageSquareText,
} from "lucide-react";
import { responses } from "../../../shared/engg";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { StageForm } from "./SubmittalForms";
import { DayWord, dayLine, nameOf, stageNames } from "./submittalParts";
// One design submittal: where it stands, every cycle with its steps, letters and
// comments, and the planned days beside the real ones.
export function Submittal({ id, t, actor, dates, go, hasPath, back }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [recording, record] = useState(false),
    [sheet, read] = useState(null),
    { data: d, error } = useServerData(
      true,
      "engg/design-submittals/" + id,
      "",
      undefined,
      String(version),
      true,
    );
  if (!d)
    return (
      <div className="enggPage dspPage">
        <PageHeader
          title={t("Design submittal")}
          parent={t("Design submittals")}
          glyph={<DraftingCompass />}
          t={t}
          back={back}
        />
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading")}
        </p>
      </div>
    );
  const action = d.next?.mayRecord && (
    <button
      type="button"
      className={phone ? "primary" : "deskAction"}
      onClick={() => record(true)}
    >
      <ClipboardCheck size={16} aria-hidden="true" />
      {t("Record next stage")}
    </button>
  );
  return (
    <div className="enggPage dspPage">
      <PageHeader
        title={d.reference}
        parent={t("Design submittals")}
        glyph={<DraftingCompass />}
        t={t}
        back={back}
        primary={phone ? null : action || null}
      />
      <div className="dspColumns">
        <section className="enggCard dspMain">
          <div className="dspBand">
            <span>
              <strong>{nameOf(d)}</strong>
              {d.title}
            </span>
            <span
              className="enggState"
              data-tone={d.stage === "IFC" ? "good" : undefined}
            >
              {t(stageNames[d.stage])}
            </span>
          </div>
          {!d.cycles.length && (
            <p className="dspEmpty">{t("The drawing has not come yet")}</p>
          )}
          {d.cycles.toReversed().map((c) => (
            <DeskSection
              key={c.cycle}
              icon={ListChecks}
              title={t("Cycle") + " " + c.cycle}
              summary={"Rev " + c.revision}
            >
              <ol className="dspSteps">
                {c.stages.map((x) => (
                  <Step key={x.id} {...{ x, t, dates, read }} />
                ))}
              </ol>
            </DeskSection>
          ))}
        </section>
        <div className="dspSide">
          <section className="enggCard">
            <DeskSection icon={DraftingCompass} title={t("Now")}>
              <dl className="dspFacts">
                <Fact name={t("With")}>
                  {d.with ??
                    (d.stage === "IFC" ? t("Issued") : t("Our team"))}
                </Fact>
                <Fact name={t("Since")}>{dates(d.since)}</Fact>
                {d.stage !== "IFC" && (
                  <Fact name={t("Days")}>{dayLine(d, t)}</Fact>
                )}
                {d.stage === "IFC" ? (
                  <Fact name={t("Release")}>
                    {d.releasedBy
                      ? t("Released by") + " " + d.releasedBy
                      : t("Waiting for release")}
                  </Fact>
                ) : (
                  <Fact name={t("Status")}>
                    <DayWord x={d} t={t} dates={dates} />
                  </Fact>
                )}
                <Fact name={t("Designer")}>{d.designer}</Fact>
                {d.proof && (
                  <Fact name={t("Proof consultant")}>{d.proof}</Fact>
                )}
                {d.package && <Fact name={t("Package")}>{d.package}</Fact>}
              </dl>
              {d.next?.stage === "IFC" && (
                <p className="dspEmpty">
                  {t(
                    "The client approved it. Send the revision for construction from the drawing register.",
                  )}
                </p>
              )}
              {d.next?.stage === "IFC" && hasPath("/engg/drawings") && (
                <div className="dspPad">
                  <button
                    type="button"
                    onClick={() => go("/engg/drawings", "All", "", d.projectId)}
                  >
                    {t("Drawing register")}
                  </button>
                </div>
              )}
            </DeskSection>
          </section>
          {d.plan.length > 0 && (
            <section className="enggCard">
              <DeskSection icon={CalendarDays} title={t("Planned and actual")}>
                <ul className="dspPlan">
                  {d.plan.map((x) => (
                    <li key={x.stage}>
                      <span>
                        <b>{t(stageNames[x.stage])}</b>
                        <small>
                          {t("Planned for")} {dates(x.planned)}
                        </small>
                      </span>
                      <span>
                        {x.actual ? dates(x.actual) : t("Not reached yet")}
                        {x.delay !== null && (
                          <small data-late={x.delay > 0 || undefined}>
                            {x.delay > 0
                              ? t.count("{count} days late", x.delay)
                              : x.delay < 0
                                ? t.count("{count} days early", -x.delay)
                                : t("On time")}
                          </small>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
        </div>
      </div>
      {phone && action && <PhoneActionBar t={t}>{action}</PhoneActionBar>}
      {recording && d.next && (
        <StageForm
          key={version}
          {...{ d, t, actor, dates }}
          close={() => record(false)}
          done={(x) => {
            refresh((n) => n + 1);
            // A letter that waits keeps the form open to say so.
            if (x) record(false);
          }}
        />
      )}
      {sheet && (
        <CommentSheet x={sheet} {...{ t, dates }} close={() => read(null)} />
      )}
    </div>
  );
}
const Fact = ({ name, children }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
function Step({ x, t, dates, read }) {
  const answered = x.comments.filter((c) => c.state !== "OPEN").length;
  return (
    <li data-stage={x.stage} data-open={!x.leftOn && x.stage !== "IFC" ? "" : undefined}>
      <div>
        <b>{t(stageNames[x.stage])}</b>
        {x.responseCode && (
          <span
            className="enggState"
            data-tone={x.returned ? "bad" : "good"}
          >
            {x.responseCode} · {t(responses[x.responseCode])}
          </span>
        )}
      </div>
      <p>
        {dates(x.on)}
        {x.leftOn && x.leftOn !== x.on && " – " + dates(x.leftOn)}
        {" · "}
        {x.party ?? x.person ?? t("Our team")}
      </p>
      <small>
        {[
          x.transmittal,
          x.contact,
          x.days !== null && dayLine(x, t),
          !x.person && t("Recorded by") + " " + x.recordedBy,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {x.note && <p className="dspNote">{x.note}</p>}
      {(x.comments.length > 0 || x.files.length > 0) && (
        <div className="dspLinks">
          {x.comments.length > 0 && (
            <button type="button" onClick={() => read(x)}>
              <MessageSquareText size={16} aria-hidden="true" />
              {t(
                answered + " of " + x.comments.length + " comments answered",
              )}
            </button>
          )}
          {x.files.map((f) => (
            <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
              <FileText size={16} aria-hidden="true" />
              {f.name}
            </a>
          ))}
        </div>
      )}
    </li>
  );
}
const commentStates = {
  OPEN: "Not answered yet",
  RESPONDED: "Answered",
  CLOSED: "Closed",
};
const sheetTitle = "Comment sheet";
function CommentSheet({ x, t, dates, close }) {
  return (
    <Overlay title={sheetTitle} close={close} t={t}>
      <div className="enggForm">
        <p>
          <small>
            {[t(stageNames[x.stage]), x.party ?? x.person, dates(x.leftOn ?? x.on)]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </p>
        <ol className="dspComments">
          {x.comments.map((c) => (
            <li key={c.id}>
              <span
                className="enggState"
                data-tone={c.state === "OPEN" ? "bad" : "good"}
              >
                {t(commentStates[c.state])}
              </span>
              <p>{c.text}</p>
              {c.answer && (
                <p className="dspNote">
                  {c.answer}
                  <small>{dates(c.answeredOn)}</small>
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </Overlay>
  );
}
