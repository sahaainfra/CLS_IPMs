// One NCR: where it stands and what comes next, what was found, what is done about it,
// what it costs and who pays, the bill lines that wait for it, the actions, and what
// people wrote.
import { useState } from "react";
import { Banknote, ClipboardList, FileWarning, History, Lock, MessageSquare, Wrench } from "lucide-react";
import { costOwners, dispositions, ncrKinds, ncrOriginWords, requestStates } from "../../../shared/qa";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { StepBar } from "../../platform/workdesk/StepBar";
import { ActionForm, ApproveForm, CostForm, EndAction, PlanForm, RectifyForm, ReturnForm, VerifyForm } from "./ncrForms";
import { daysWord, ncrsApi, NcrWord, openWord, rupees, Severity, used } from "./ncrParts";
import { amount, Checklist, Facts, LinkButton, moment, Photos, registerPath, shortDay, StateWord, useLargePhoto } from "./rfiParts";
import { strength, useSend } from "./testParts";
const forms = { plan: PlanForm, cost: CostForm, rectify: RectifyForm, verify: VerifyForm, approve: ApproveForm, return: ReturnForm, action: ActionForm };
export function NcrPage({ actor, d, phone, go, hasPath, refresh, t }) {
  const { look, large } = useLargePhoto(t),
    [doing, act] = useState(""),
    [ending, end] = useState(null),
    Form = forms[doing],
    concession = d.status === "CONCESSION_REVIEW",
    press = (key, label, main = true) => (
      <button key={key} type="button" data-act={key} className={main ? "primary" : ""} onClick={() => act(key)}>
        {t(label)}
      </button>
    ),
    buttons = [
      d.can.approve && press("approve", concession || !d.lastStep ? "Agree" : "Close NCR"),
      d.can.verify && press("verify", "Verify"),
      d.can.rectify && press("rectify", d.repaired ? "Repaired again" : "Rectified", !d.repaired),
      d.can.decide && press("plan", d.disposition ? "Change the decision" : "Decide", !d.disposition),
      d.can.approve && press("return", "Send back", false),
    ].filter(Boolean),
    shared = { d, actor, go, hasPath, act, look, t };
  return (
    <>
      <div className="siteScroll rfiGrid" data-ncr={d.reference}>
        <section className="siteCard pourTop">
          <div className="siteHead">
            <h3>
              {d.defect}
              <small>{[d.projectId, d.location, d.whose ?? t("Our own work")].join(" · ")}</small>
            </h3>
            <span className="ncrMarks">
              <Severity value={d.severity} t={t} />
              <NcrWord d={d} t={t} big />
            </span>
          </div>
          <StepBar steps={d.steps.map((x) => t(x))} current={d.at} />
          {d.held.length > 0 && (
            <p className="siteWarn" role="note" data-hold="">
              <Lock size={14} aria-hidden="true" /> {t("The bill lines of this work are held until this NCR is closed.")}
            </p>
          )}
          {d.sentBack && (
            <p className="siteWarn" role="note">
              {t("Sent back")}: {d.sentBack}
            </p>
          )}
          {d.waitingWith.length > 0 && (
            <p className="siteNote" data-with="">
              {t("With")} {d.waitingWith.join(", ")}
            </p>
          )}
          {d.concession?.consultant === "INVITED" && <p className="siteNote">{t("Waiting for the client's consultant")}</p>}
          {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
        </section>
        <div className="siteList">
          <Found {...shared} />
          <Plan {...shared} />
          <Actions {...shared} end={end} />
        </div>
        <div className="siteList">
          <Cost {...shared} />
          <Held {...shared} />
          <Thread {...shared} refresh={refresh} />
          <section className="siteCard">
            <DeskSection title={t("History")} icon={History} initial={false}>
              <Facts
                rows={[
                  [t("Raised by"), d.raisedBy],
                  [t("Found on"), shortDay(d.foundOn)],
                  [t("Repaired"), d.repaired && moment(d.repaired.at)],
                  [t("Closed"), d.closedAt && moment(d.closedAt)],
                ]}
              />
              {d.hasPaper && <ApprovalProtocol quiet docType={d.docType} docId={d.id} language={actor.language} />}
            </DeskSection>
          </section>
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {large}
      {Form && (
        <Form
          {...{ d, actor, t }}
          close={() => act("")}
          done={() => {
            act("");
            refresh();
          }}
        />
      )}
      {ending && (
        <EndAction
          {...{ d, actor, t }}
          action={ending}
          close={() => end(null)}
          done={() => {
            end(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
// ---------- what was found ----------
function Found({ d, actor, go, hasPath, look, t }) {
  const s = d.source,
    seen = d.can.seeRequests && hasPath(registerPath),
    request = s?.request;
  return (
    <section className="siteCard" data-found="">
      <DeskSection title={t("What was found")} icon={FileWarning}>
        <Facts
          rows={[
            [t("From|source"), request ? request.reference : s?.test ? s.test.reference + " · " + t(s.test.title) : t(ncrOriginWords[d.originKind ?? "OTHER"])],
            [t("Kind"), d.kind && t(ncrKinds[d.kind])],
            [t("Elements"), s?.elements.join(", ")],
            ["WBS", [d.wbsCode, d.wbsName].filter(Boolean).join(" · ")],
            [t("Activity"), d.activity?.title],
            [t("Work order"), [d.workOrder, d.item].filter(Boolean).join(" · ")],
            [t("Grade"), s?.grade],
            [t("Strength"), s?.meanMilli && strength(s.meanMilli) + " MPa"],
            [t("Pour card"), s?.pourCard?.reference],
            [t("Load"), s?.ticket && [s.ticket.number, s.ticket.truck].filter(Boolean).join(" · ")],
            [t("Batch"), s?.batch],
            [t("Found by"), s?.foundBy && s.foundBy + " · " + moment(s.foundAt)],
            [t("Days open"), daysWord(d.daysOpen, t)],
          ]}
        />
        {request && seen && (
          <div className="siteButtons">
            <LinkButton onClick={() => go(registerPath, "All", request.id, d.projectId)}>{request.reference}</LinkButton>
          </div>
        )}
        <Photos ids={[...d.photoIds.found, ...(s?.photoIds ?? [])]} photos={d.photos} look={look} t={t} />
        {d.drawings.length > 0 && <DrawingRefChips refs={d.drawings} actor={actor} />}
      </DeskSection>
      {s?.lines.length > 0 && (
        <div className="ncrChecks">
          <Checklist bare lines={s.lines} photos={d.photos} look={look} t={t} />
        </div>
      )}
    </section>
  );
}
// ---------- what is done ----------
function Plan({ d, go, hasPath, look, t }) {
  const c = d.concession,
    r = d.recheck;
  return (
    <section className="siteCard" data-plan="">
      <DeskSection title={t("Decision and repair")} icon={Wrench} summary={d.disposition ? t(dispositions[d.disposition]) : null}>
        {!d.disposition && <p className="siteNote">{t("The Quality Manager decides what is done")}</p>}
        <Facts
          rows={[
            [t("Plan"), d.plan],
            [t("Who does it"), d.planBy],
            [t("Ready by"), d.planDueOn && shortDay(d.planDueOn)],
            [t("Reason of the concession"), c?.reason],
            [t("Lower rate"), c?.ratePaise && rupees(c.ratePaise)],
            [t("Signed by the client's consultant"), c?.signedAt && c.signedBy + " · " + moment(c.signedAt)],
            [t("What was done"), d.repaired?.words],
            [t("Checked again"), r && r.reference + " · " + t(requestStates[r.state])],
          ]}
        />
        <Photos ids={d.photoIds.repair} photos={d.photos} look={look} t={t} />
        {r && d.can.seeRequests && hasPath(registerPath) && (
          <div className="siteButtons">
            <LinkButton onClick={() => go(registerPath, "All", r.id, d.projectId)}>{r.reference}</LinkButton>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
// ---------- the cost ----------
function Cost({ d, go, hasPath, act, t }) {
  const { lines, debitNote: n } = d.cost,
    sees = "totalPaise" in d.cost,
    notes = "/ctr/debit-notes";
  return (
    <section className="siteCard" data-cost="">
      <DeskSection title={t("Cost and who pays")} icon={Banknote} summary={sees && d.cost.totalPaise !== null ? rupees(d.cost.totalPaise) : null}>
        <Facts rows={[[t("Who pays"), d.costOwner && t(costOwners[d.costOwner])]]} />
        {lines.length > 0 ? (
          <div className="rfiTable ncrFull">
            <table>
              <thead>
                <tr>
                  <th>{t("Used")}</th>
                  <th className="num">{t("Quantity")}</th>
                  {sees && <th className="num">{t("Amount")}</th>}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} data-cost-line={l.label}>
                    <th scope="row">
                      {t(l.label)}
                      {l.noRate ? (
                        <small className="siteGap">{t("No approved rate yet")}</small>
                      ) : (
                        sees && <small>{t(l.rateSource)}</small>
                      )}
                    </th>
                    <td className="num">
                      <span className="rfiLine">{used(l, t)}</span>
                      {sees && l.ratePaise && <small className="rfiLine">{rupees(l.ratePaise)}</small>}
                    </td>
                    {sees && <td className="num rfiLine">{rupees(l.amountPaise)}</td>}
                  </tr>
                ))}
              </tbody>
              {sees && (
                <tfoot>
                  <tr className="ncrTotal">
                    <th scope="row" colSpan={2}>
                      {t("Total")}
                    </th>
                    <td className="num rfiLine" data-total="">
                      {rupees(d.cost.totalPaise)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ) : (
          <p className="siteNote">{t(d.cost.totalPaise === 0 ? "No cost for us" : "No cost entered yet")}</p>
        )}
        {n && (
          <Facts
            rows={[
              [t("Debit note"), n.reference + " · " + t(n.status)],
              [t("Amount"), sees ? rupees(n.amountPaise) : null],
              [t("Answer"), n.answer],
            ]}
          />
        )}
        {d.tests.length > 0 && (
          <ul className="siteLevels">
            {d.tests.map((x) => (
              <li key={x.id} data-test={x.reference}>
                <span>
                  <b>{x.reference}</b> · {t(x.title)}
                  <small>
                    {[x.laboratory, x.doneOn ? t("Done") + " " + shortDay(x.doneOn) : t("Due") + " " + shortDay(x.dueOn), "amountPaise" in x && rupees(x.amountPaise)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="siteButtons">
          {d.cost.canChange && (
            <button type="button" data-act="cost" onClick={() => act("cost")}>
              {t(lines.length ? "Change the cost" : "Enter the cost")}
            </button>
          )}
          {n?.open && hasPath(notes) && <LinkButton onClick={() => go(notes, "All", n.id, d.projectId)}>{n.reference}</LinkButton>}
        </div>
      </DeskSection>
    </section>
  );
}
// ---------- the bill lines that wait ----------
const Held = ({ d, go, hasPath, t }) => (
  <section className="siteCard" data-held={d.held.length}>
    <DeskSection title={t("Bill hold")} icon={Lock} count={d.held.length}>
      {d.held.length ? (
        <ul className="siteLevels">
          {d.held.map((l) => (
            <li key={l.id} data-held-line={l.measurement}>
              <span>
                <b>
                  {l.measurement} · {l.order}
                </b>
                <small>{[l.description, l.location].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="num ncrHeld">
                <b className="rfiLine">{amount(l.quantityMilli) + " " + l.unit}</b>
                {"amountPaise" in l && <small className="rfiLine">{rupees(l.amountPaise)}</small>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="siteNote">{t("No measured line of this work is held")}</p>
      )}
      {d.held.length > 0 && d.can.seeMeasures && hasPath("/ctr/ncr-holds") && (
        <div className="siteButtons">
          <LinkButton onClick={() => go("/ctr/ncr-holds", "All", "", d.projectId)}>{t("NCR holds")}</LinkButton>
        </div>
      )}
    </DeskSection>
  </section>
);
// ---------- the actions ----------
const Actions = ({ d, act, end, look, t }) => (
  <section className="siteCard" data-actions="">
    <DeskSection
      title={t("Actions")}
      icon={ClipboardList}
      count={d.actions.filter((a) => a.state === "DONE").length + " / " + d.actions.length}
    >
      {!d.actions.length && <p className="siteNote">{t("No action yet")}</p>}
      <ul className="siteLevels">
        {d.actions.map((a) => (
          <li key={a.id} data-action={a.kind}>
            <span>
              <b>{a.action}</b>
              <small>{[t(a.kindWord), a.owner, t("Due") + " " + shortDay(a.dueOn)].join(" · ")}</small>
              {a.evidence && <small>{[a.evidence, a.doneBy, moment(a.doneAt)].join(" · ")}</small>}
              <Photos ids={a.photoIds} photos={d.photos} look={look} t={t} />
            </span>
            {a.canEnd ? (
              <button type="button" onClick={() => end(a)}>
                {t("Done")}
              </button>
            ) : (
              <StateWord state={a.state === "DONE" ? "CLEARED" : ""} late={a.late} word={a.state === "DONE" ? "Done" : a.late ? "Late" : openWord} t={t} />
            )}
          </li>
        ))}
      </ul>
      {d.can.act && (
        <div className="siteButtons">
          <button type="button" data-act="action" onClick={() => act("action")}>
            {t("Add an action")}
          </button>
        </div>
      )}
    </DeskSection>
  </section>
);
// ---------- the messages ----------
function Thread({ d, refresh, t }) {
  const [words, write] = useState(""),
    { busy, run, error } = useSend(t);
  return (
    <section className="siteCard">
      <DeskSection title={t("Messages")} icon={MessageSquare} count={d.comments.length || null} initial={d.comments.length > 0}>
        <ul className="ncrThread">
          {d.comments.map((c) => (
            <li key={c.id}>
              {c.words}
              <small>{[c.by, moment(c.at)].join(" · ")}</small>
            </li>
          ))}
        </ul>
        <form
          className="siteForm"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              (send) => send(ncrsApi + "/" + d.id + "/comments", { words }),
              () => {
                write("");
                refresh();
              },
            );
          }}
        >
          <label>
            {t("Message")}
            <textarea rows={2} required maxLength={1000} value={words} onChange={(e) => write(e.target.value)} />
          </label>
          {error}
          <div className="siteActs">
            <button disabled={busy}>{t("Send")}</button>
          </div>
        </form>
      </DeskSection>
    </section>
  );
}
