// Drawings approvals: what waits for me and everything that waits, with the steps
// of each paper, who has it and since when. A computer shows the list and one
// paper side by side; a phone opens the paper with its buttons at the bottom.
import { useState } from "react";
import { Check, FileText, Minus, ShieldCheck } from "lucide-react";
import {
  approvalsPath as path,
  enggTypes,
  releaseType,
} from "../../../shared/engg";
import { longDateTime } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useWords } from "./drawingParts";
import { Views } from "./movementParts";
import { Pages } from "./Register";
import "./engg.css";
import "./register.css";
import "./submittals.css";
import "./movement.css";
import "./approvals.css";
const kinds = {
  ENGG_DRAWING_IFC: "Issue for construction",
  ENGG_TRANSMITTAL: "Transmittal",
  ENGG_RFI_ISSUE: "Technical query",
  ENGG_RFI_CLOSE: "Closing of a technical query",
  ENGG_WITHDRAWAL: "Withdrawal of a revision",
  ENGG_RELEASE: "Release to site",
};
const done = ["APPROVED", "ACKNOWLEDGED"];
// The steps of a paper in one line: done, whose turn it is, still to come.
export const Steps = ({ steps, t }) => (
  <span className="apSteps">
    {steps.map((s) => (
      <span key={s.code} data-state={s.state}>
        {done.includes(s.state) ? (
          <Check size={13} role="img" aria-label={t("Done")} />
        ) : s.state === "SKIPPED" ? (
          <Minus size={13} role="img" aria-label={t("Skipped")} />
        ) : null}
        {t(s.label)}
      </span>
    ))}
  </span>
);
const Waits = ({ x, t }) => (
  <span
    className="enggState"
    data-tone={x.overdue || x.state === "RETURNED" ? "bad" : "wait"}
  >
    {t(
      x.overdue ? "Overdue" : x.state === "RETURNED" ? "Sent back" : "Waiting",
    )}
  </span>
);
function Row({ x, t, chosen, open, several }) {
  return (
    <button
      type="button"
      className="workRow apRow"
      data-paper={x.reference}
      data-mine={x.mine}
      aria-current={chosen}
      onClick={() => open(x)}
    >
      <span>
        <small>
          {[t(kinds[x.docType]), several && x.project].filter(Boolean).join(" · ")}
        </small>
        <b>{x.reference}</b>
        {x.about && <span className="apAbout">{x.about}</span>}
        <Steps {...{ steps: x.steps, t }} />
        <small>
          {x.names.length > 0 &&
            t("Waiting with {name}", { name: x.names.join(", ") }) + " · "}
          {t("Since")} {longDateTime(x.since)}
          {x.cycle > 1 && " · " + t("Cycle") + " " + x.cycle}
        </small>
        {x.remark && <small className="enggBack">{x.remark}</small>}
      </span>
      <Waits {...{ x, t }} />
    </button>
  );
}
export default function Approvals({ actor, go, scope, route }) {
  const { t } = useWords(actor),
    split = !usePhone(1079),
    [view, pick] = useState("MINE"),
    [page, turn] = useState(1),
    [version, bump] = useState(0),
    { data: d, error } = useServerData(
      true,
      "engg/approvals",
      "",
      {
        projectId: scope || "all",
        ...(view === "MINE" && { waitingWith: "me" }),
        page: String(page),
      },
      String(version),
      true,
    ),
    // The address names the paper, so that a link and a reload open it again.
    [docType, docId] = String(route.id ?? "").split("~"),
    chosen = [...enggTypes, releaseType].includes(docType) && docId ? route.id : "",
    row = d?.rows.find((x) => x.id === chosen),
    open = (x) => go(path, "All", x.id, split ? scope : x.project),
    list = () => go(path, "All", "", scope),
    paper = chosen && (
      <Paper
        key={chosen}
        {...{ actor, t, row, docType, docId }}
        changed={() => bump((n) => n + 1)}
      />
    );
  return (
    <div className="enggPage dspPage regPage movePage apPage">
      <PageHeader
        title={!split && chosen ? (row?.reference ?? t("Approval")) : t("Drawings approvals")}
        parent={t(!split && chosen ? "Drawings approvals" : "Drawings")}
        glyph={<ShieldCheck />}
        t={t}
        back={!split && chosen ? list : () => go("/home", "All", "", scope)}
      />
      {!split && chosen ? (
        paper
      ) : !d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Views
            label={t("Drawings approvals")}
            t={t}
            at={view}
            choose={(v) => {
              turn(1);
              pick(v);
            }}
            views={[
              ["MINE", "With me", d.counts.mine],
              ["", "All waiting", d.counts.all],
            ]}
          />
          <div className={"apColumns" + (paper ? " open" : "")}>
            <section className="enggCard dspList" aria-label={t("Drawings approvals")}>
              {d.rows.length ? (
                d.rows.map((x) => (
                  <Row
                    key={x.id}
                    {...{ x, t, open }}
                    chosen={x.id === chosen}
                    several={d.projects.length > 1}
                  />
                ))
              ) : (
                <p role="status" className="dspEmpty">
                  {t(view === "MINE" ? "Nothing waits for you" : "Nothing waits here")}
                </p>
              )}
            </section>
            {paper}
          </div>
          <Pages page={d.page} turn={turn} t={t} />
        </>
      )}
    </div>
  );
}
// One paper. Its record is one press away: nobody approves a drawing unseen.
function Paper({ actor, t, row, docType, docId, changed }) {
  const release = docType === releaseType;
  return (
    <div className="apPaper" data-open-paper={docType}>
      {row && (
        <section className="enggCard apAsk">
          <p>
            <small>{t(kinds[docType])}</small>
            <b>{row.about}</b>
          </p>
          {row.link && (
            <button
              type="button"
              className={release && row.mine ? "primary" : "deskAction"}
              onClick={() => (location.hash = row.link)}
            >
              <FileText size={16} aria-hidden="true" />
              {t(release && row.mine ? "Release to site" : "Open the record")}
            </button>
          )}
          {release && <Steps {...{ steps: row.steps, t }} />}
        </section>
      )}
      {!release && (
        <ApprovalProtocol
          docType={docType}
          docId={docId}
          language={actor.language}
          onChange={changed}
          summary={row?.reference}
        />
      )}
      {release && !row && (
        <section className="enggCard">
          <p role="status" className="dspEmpty">
            {t("This does not wait any more")}
          </p>
        </section>
      )}
    </div>
  );
}
