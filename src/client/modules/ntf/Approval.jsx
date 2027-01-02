import { ChevronRight, FileCheck2, FileText, History, Link2, MessageSquare, Paperclip } from "lucide-react";
import { acts, approvalTo, chatPath } from "../../../shared/approvalAlerts";
import { paperStates } from "../../../shared/finTrace";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { aboutText, stateWords } from "../../platform/messages/ApprovalCard";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { workflowPage } from "../workflow";
import "../fin/accountSettings.css";
import "./approval.css";
// The approval of one paper: what it is, who approved it at each level in every
// cycle, the records before and after it, and the groups that were told.
const tones = { APPROVED: "good", DONE: "good", REJECTED: "bad", STOPPED: "bad" };
const Word = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
const actWords = {
  submit: "Submitted",
  resubmit: "Sent again",
  approve: "Approved",
  acknowledge: "Acknowledged",
  return: "Sent back",
  reject: "Rejected",
  withdraw: "Withdrawn",
  skipped: "Skipped",
};
const actTones = { approve: "good", acknowledge: "good", return: "bad", reject: "bad" };
export default function Approval({ actor, route, go, hasPath, scope }) {
  const lang = actor.language,
    phone = usePhone(),
    t = (key, values = {}) => say(lang, key, values),
    known = !!route.docType && !!route.id,
    { data: d, error } = useServerData(
      known,
      "approvals/" + route.docType + "/" + encodeURIComponent(route.id),
    ),
    back = () => (history.length > 1 ? history.back() : go("/home", "All", "", scope)),
    p = d?.paper;
  if (!d)
    return (
      <div className="accPage apPage">
        <PageHeader title={t("Approval")} glyph={<FileCheck2 />} t={t} back={back} />
        {error || !known ? (
          <ApiState error={error ?? { state: "missing" }} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  const open = (to) => go(approvalTo(to.docType, to.docId), "All", "", scope),
    // Its own page where it has one, or the page where every approval is decided.
    own = () =>
      p.page && hasPath(p.page)
        ? go(p.page, "All", p.docId, p.project ?? scope)
        : go(workflowPage.path, "All", p.docId, p.project ?? scope, { q: p.docType }),
    facts = [
      // The head of a phone cuts a long number, so it stands here whole.
      ["Paper", t(p.title) + (phone ? " · " + p.docNo : "")],
      ["About", aboutText(p.about, lang)],
      ["Project", p.projectName],
      ["Party", p.party],
      ["WBS", p.wbs.slice(0, 4).join(", ") + (p.wbs.length > 4 ? " +" + (p.wbs.length - 4) : "")],
      ["Date", p.day && fullDate(p.day)],
      ["Amount", p.amountPaise != null ? cash(p.amountPaise) : p.hidesAmount ? t("No amount") : null],
      ["Waiting with", d.waitingWith.join(", ")],
    ].filter(([, value]) => value),
    paper = (
      <button type="button" className="primary" onClick={own}>
        {t("Open the paper")}
      </button>
    );
  return (
    <div className="accPage apPage">
      <PageHeader
        title={p.docNo}
        parent={t("Approval")}
        glyph={<FileCheck2 />}
        t={t}
        back={back}
        status={p.status ? <Word tone={tones[p.status]}>{t(stateWords[p.status])}</Word> : null}
        primary={phone ? null : paper}
      />
      <section className="accCard">
        <DeskSection title={t("Paper")} icon={FileText}>
          <dl className="apFacts">
            {facts.map(([label, value]) => (
              <div key={label} data-fact={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <Terms d={d} t={t} />
          {/* On a phone the head has room for the number of the paper, not for a button too. */}
          {phone && <div className="apOpen">{paper}</div>}
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Linked records")} icon={Link2} count={d.linked.nodes.length}>
          {d.linked.nodes.length ? (
            <ol className="apChain">
              {d.linked.nodes.map((n) => (
                <Node key={n.key} n={n} {...{ t, open }} />
              ))}
            </ol>
          ) : (
            <p className="accNote">{t("No linked record")}</p>
          )}
          {d.linked.more > 0 && <p className="accNote">{t("{n} more", { n: d.linked.more })}</p>}
        </DeskSection>
      </section>
      <div className="apSplit">
        <section className="accCard">
          <DeskSection title={t("Approval history")} icon={History}>
            {d.history.length ? (
              d.history.map((c) => <Cycle key={c.cycle} c={c} many={d.history.length > 1} t={t} />)
            ) : (
              <p className="accNote">{t("Nobody has to approve this paper")}</p>
            )}
            {d.signOff && <SignOff s={d.signOff} t={t} />}
          </DeskSection>
        </section>
        <section className="accCard">
          <DeskSection title={t("Posted in")} icon={MessageSquare} count={d.posted.length}>
            {d.posted.length ? (
              <ul className="accRows">
                {d.posted.map((g, i) => (
                  <li key={i} data-group={g.title ?? g.project}>
                    <Group g={g} t={t} go={go} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="accNote">{t("No group was told of this paper")}</p>
            )}
          </DeskSection>
        </section>
      </div>
      {p.files && actor.permissions.includes("core.file.view") && p.project && (
        <section className="accCard">
          <DeskSection title={t("Files and photos")} icon={Paperclip}>
            <RecordFiles actor={actor} projectId={p.project} entityType={p.files} entityId={p.docId} language={lang} canAttach={false} />
          </DeskSection>
        </section>
      )}
    </div>
  );
}
function Terms({ d, t }) {
  return (
    <>
      {d.conditions.length > 0 && (
        <div className="apTerms">
          <b>{t("Approved with conditions")}</b>
          <ul>
            {d.conditions.map((x, i) => (
              <li key={i}>{[x.text, x.owner, x.due && t("due {day}", { day: fullDate(x.due) })].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
        </div>
      )}
      {d.held.length > 0 && (
        <div className="apTerms">
          <b>{t("Lines held back")}</b>
          <ul>
            {d.held.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
function Node({ n, t, open }) {
  if (n.hidden)
    return (
      <li data-closed>
        <small>{t(n.label)}</small>
        <Word>{t("No access")}</Word>
      </li>
    );
  const body = (
    <>
      <span className="apNodeTop">
        <small>{t(n.label)}</small>
        <Word tone={tones[n.state]}>{t(paperStates[n.state])}</Word>
      </span>
      <b>{n.no}</b>
      <small>
        {[
          n.amountPaise != null && cash(n.amountPaise),
          n.day && fullDate(n.day),
          n.approvedBy && t("Approved: {name}", { name: n.approvedBy.name }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </>
  );
  return (
    <li data-own={n.own || undefined} data-node={n.label}>
      {n.to && !n.own ? (
        <button type="button" className="workRow" onClick={() => open(n.to)}>
          {body}
        </button>
      ) : (
        <div>{body}</div>
      )}
    </li>
  );
}
function Cycle({ c, many, t }) {
  return (
    <div data-cycle={c.cycle}>
      {many && <h3 className="apCycle">{t("Cycle {n}", { n: c.cycle })}</h3>}
      <ol className="apTimeline">
        {c.rows.map((r, i) => (
          <li key={i} data-act={r.action}>
            <span>
              {r.at && <small>{longDateTime(r.at)}</small>}
              <b>{r.name ?? t(r.designation)}</b>
              {r.name && r.designation && <small>{t(r.designation)}</small>}
              {r.remark && <small className="apRemark">{r.action === "skipped" ? t(r.remark) : r.remark}</small>}
            </span>
            <Word tone={actTones[r.action]}>{t(actWords[r.action] ?? r.action)}</Word>
          </li>
        ))}
      </ol>
    </div>
  );
}
function SignOff({ s, t }) {
  const line = (x) => (x ? [x.name, x.designation && t(x.designation), x.at && longDateTime(x.at)].filter(Boolean).join(" · ") : "–");
  return (
    <dl className="apSign">
      <div>
        <dt>{t("Generated by")}</dt>
        <dd>{line(s.generatedBy)}</dd>
      </div>
      {s.approvedBy.length > 0 && (
        <div>
          <dt>{t("Approved by")}</dt>
          <dd>
            {s.approvedBy.map((x, i) => (
              <span key={i}>{line(x)}</span>
            ))}
          </dd>
        </div>
      )}
      <div>
        <dt>{t("Authorised by")}</dt>
        <dd>{line(s.authorisedBy)}</dd>
      </div>
    </dl>
  );
}
function Group({ g, t, go }) {
  const name = g.kind === "PROJECT" ? t("Project team") + " · " + g.project : g.kind === "DEPARTMENT" ? t(g.title) : g.title,
    facts = [
      t(acts[g.act]) + (g.cycle > 1 ? " · " + t("Cycle {n}", { n: g.cycle }) : ""),
      g.at ? longDateTime(g.at) : t("Waiting to be posted"),
      !g.showsAmount && t("No amount"),
    ]
      .filter(Boolean)
      .join(" · "),
    body = (
      <span>
        <b>{name}</b>
        <small>{facts}</small>
      </span>
    );
  // Only a person who is in the group can go back into it.
  return g.group ? (
    <button
      type="button"
      className="workRow accPick"
      onClick={() => go(chatPath, "All", "", g.project ?? "", g.kind === "PROJECT" ? {} : { q: g.group })}
    >
      {body}
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  ) : (
    <div className="apGroup">{body}</div>
  );
}
