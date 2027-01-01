// The penalties of the client on us: the notice with its clause and amount, what we
// answered, and the way back to the subcontractor: full, a part or ours, decided by the
// Project Manager. ?id= opens one.
import { useState } from "react";
import { FileText, Handshake, Plus, Undo2 } from "lucide-react";
import { clientPenaltyStates } from "../../../shared/hse";
import { observationsPath } from "../../../shared/hseChecks";
import { clientPenaltiesPath, passOnResults } from "../../../shared/hsePenalties";
import { debitPath } from "../../../shared/debitNotes";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, Paper, uploadAll } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { Facts, rupees, shortDay } from "../site/deskParts";
import { sitesPath } from "./checkParts";
import { backWords, NoteWord, paise, PenaltiesOff, typed } from "./penaltyParts";
import { indiaDay, useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const api = "hse/client-penalties";
export default function ClientPenalties({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [doing, act] = useState(""),
    { data: d, error } = useServerData(!!project, api, "", { projectId: project }, String(version), true),
    x = (route.id && d?.rows.find((r) => r.id === route.id)) || null,
    home = () => go(clientPenaltiesPath, "All", "", scope),
    props = {
      actor,
      d,
      x,
      t,
      close: () => act(""),
      done: () => {
        act("");
        bump((n) => n + 1);
      },
    },
    button = (k, word, primary = false) => (
      <button key={k} type="button" className={primary ? "primary" : undefined} data-do={k} onClick={() => act(k)}>
        {t(word)}
      </button>
    ),
    // At most two of them stand in the bar of a phone; the others are in the card.
    steps = !x
      ? []
      : x.can.decide
        ? Object.entries(passOnResults).map(([k, word]) => button(k, word, k === "FULL"))
        : [x.can.passOn && button("pass", "Pass on to the subcontractor", true), x.can.state && button("state", "New state")].filter(Boolean),
    add = !route.id && d?.can.record && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act("new")}>
        <Plus size={16} aria-hidden="true" />
        {t("Add a notice")}
      </button>
    );
  useTop(route.id);
  return (
    <div className="sitePage hsePenalties">
      <PageHeader
        title={x ? x.reference : t("Client penalties")}
        parent={t(route.id ? "Client penalties" : "Safety")}
        glyph={<Handshake />}
        t={t}
        back={() => (route.id ? home() : go("/home", "All", "", scope))}
        project={route.id ? null : site.select}
        primary={phone ? null : add || null}
      />
      {!d ? (
        <Wait error={error ?? site.error} t={t} />
      ) : route.id ? (
        !x ? (
          <p className="siteCard siteNote" role="alert">
            {t("Record not found")}
          </p>
        ) : (
          <One {...{ x, go, t }} language={actor.language}>
            {steps.length > 0 && <div className="siteButtons">{steps}</div>}
          </One>
        )
      ) : (
        <div className="siteScroll hseStack">
          {!d.on && <PenaltiesOff t={t} />}
          <section className="siteCard" data-total={d.rows.length}>
            <DeskSection title={t("Notices of the client")} icon={FileText} count={d.rows.length}>
              {!d.rows.length && <p className="siteNote">{t("No penalty of the client at this site")}</p>}
              <ul className="siteRows">
                {d.rows.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="workRow sitePick deskRow" data-csp={r.reference} onClick={() => go(clientPenaltiesPath, "All", r.id, r.projectId)}>
                      <span>
                        <small>{[r.reference, shortDay(r.noticeOn), r.firm, r.clause].filter(Boolean).join(" · ")}</small>
                        <b>{r.words}</b>
                        <small>{[r.location, r.party, backWords(r, t)].filter(Boolean).join(" · ")}</small>
                        <span className="hseChips">
                          <span className="siteState" data-tone={["ACCEPTED", "DEDUCTED"].includes(r.state) ? "bad" : undefined}>
                            {t(r.stateWord)}
                          </span>
                          <NoteWord x={r} t={t} />
                        </span>
                      </span>
                      <b className="penaltyMoney">{rupees(r.amountPaise)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
        </div>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {doing === "new" && <NoticeForm {...props} project={project} />}
      {doing === "state" && <StateForm {...props} />}
      {doing === "pass" && <PassForm {...props} />}
      {Object.hasOwn(passOnResults, doing) && <DecideForm {...props} result={doing} />}
    </div>
  );
}
function One({ x, go, language, children, t }) {
  return (
    <div className="siteList hseTwo siteScroll" data-penalty={x.reference}>
      <section className="siteCard">
        <DeskSection title={t("Notice of the client")} icon={FileText}>
          <div className="siteHead">
            <h3>{x.words}</h3>
            <span className="siteState" data-tone={["ACCEPTED", "DEDUCTED"].includes(x.state) ? "bad" : undefined}>
              {t(x.stateWord)}
            </span>
          </div>
          <p className="penaltyAmount">
            <strong>{rupees(x.amountPaise)}</strong>
          </p>
          <Facts
            rows={[
              [t("From"), x.firm],
              [t("Number of the notice"), x.noticeNo],
              [t("Date of the notice"), fullDate(x.noticeOn)],
              [t("Clause"), x.clause],
              [t("Place"), x.location],
              [t("Part of the work"), x.wbsCode],
              [t("About"), x.about && [x.about.reference, x.about.words].filter(Boolean).join(" · ")],
              [t("Our bill"), x.ourBillNo && `${x.ourBillNo}, ${fullDate(x.ourBillOn)}`],
            ]}
          />
          {x.notice && <Paper file={x.notice} name="Notice" t={t} />}
          {x.about?.type === "OBSERVATION" && (
            <div className="siteButtons">
              <button type="button" onClick={() => go(observationsPath, "All", x.about.id, x.projectId)}>
                {t("Open the observation")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      <section className="siteCard" data-back={x.backState}>
        <DeskSection title={t("Back to the subcontractor")} icon={Undo2}>
          {x.backState !== "OPEN" && (
            <p className="penaltyAmount">
              <strong>{rupees(x.backState === "OURS" ? 0 : x.backPaise)}</strong>
              <span>{x.party}</span>
            </p>
          )}
          <Facts
            rows={[
              [t("State"), backWords(x, t)],
              [t("Proposed party"), x.proposal && `${x.proposal.party} (${x.proposal.why})`],
              [t("Why this party"), x.backReason],
              [t("Why it is ours"), x.backState === "OURS" ? x.sentBack : null],
            ]}
          />
          {x.debitNote && (
            <div className="siteButtons">
              <NoteWord x={x} t={t} />
              <button type="button" onClick={() => go(debitPath, "All", x.debitNote, x.projectId)}>
                {t("Open the debit note")}
              </button>
            </div>
          )}
          {x.can.decide && <p className="siteNote">{t("Full or a part makes a draft debit note with the notice. Ours stays a cost of poor safety.")}</p>}
          {children}
          {x.backState !== "OPEN" && <ApprovalProtocol quiet docType="HSE_CLIENT_PENALTY" docId={x.id} language={language} />}
        </DeskSection>
      </section>
    </div>
  );
}
function NoticeForm({ actor, d, project, x: _, ...props }) {
  const { t } = props,
    { clauses, observations, findings } = d.form,
    [files, change] = useState([]),
    [about, tell] = useState(""),
    [place, go] = useState(""),
    [amount, count] = useState("");
  return (
    <EntryForm
      {...props}
      wide
      title={t("Add a notice")}
      save={async (v, send) => {
        const [fileId] = await uploadAll(actor, files),
          [type, id] = about.split(":"),
          seen = type === "OBSERVATION" && observations.find((o) => o.id === id);
        return send(api, {
          projectId: project,
          noticeNo: v.noticeNo || undefined,
          noticeOn: v.noticeOn,
          firm: v.firm,
          clauseId: v.clauseId || undefined,
          words: v.words,
          location: v.location,
          amountPaise: paise(v.amount),
          wbsCode: seen ? seen.wbsCode || undefined : undefined,
          observationId: seen ? id : undefined,
          findingId: type === "FINDING" ? id : undefined,
          fileId,
        });
      }}
    >
      <div className="sitePair">
        <label>
          {t("From")}
          <input name="firm" required maxLength={200} placeholder={t("Client or its engineer")} />
        </label>
        <label>
          {t("Number of the notice")}
          <input name="noticeNo" maxLength={80} />
        </label>
      </div>
      <div className="sitePair">
        <label>
          {t("Date of the notice")}
          <input name="noticeOn" type="date" required max={indiaDay(new Date())} />
        </label>
        <label>
          {t("Amount")} (₹)
          <input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required value={amount} onChange={(e) => count(e.target.value)} />
        </label>
      </div>
      {clauses.length > 0 && (
        <label>
          {t("Contract clause")}
          <select
            name="clauseId"
            onChange={(e) => {
              const c = clauses.find((k) => k.id === e.target.value);
              if (c?.defaultPaise && !amount) count(typed(c.defaultPaise));
            }}
          >
            <option value="">{t("Not chosen")}</option>
            {clauses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("What it is about")}
        <select
          name="about"
          value={about}
          onChange={(e) => {
            const [type, id] = e.target.value.split(":"),
              from = (type === "OBSERVATION" ? observations : findings).find((o) => o.id === id);
            tell(e.target.value);
            if (from?.location) go(from.location);
          }}
        >
          <option value="">{t("Not chosen")}</option>
          {findings.length > 0 && (
            <optgroup label={t("Findings of the client")}>
              {findings.map((f) => (
                <option key={f.id} value={"FINDING:" + f.id}>
                  {f.reference}/{f.no} · {f.words}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={t("Safety observations")}>
            {observations.map((o) => (
              <option key={o.id} value={"OBSERVATION:" + o.id}>
                {o.reference} · {o.finding}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <label>
        {t("What the penalty is for")}
        <textarea name="words" required maxLength={1000} rows={2} />
      </label>
      <label>
        {t("Place")}
        <input name="location" required maxLength={200} value={place} onChange={(e) => go(e.target.value)} />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={project} label="Notice" many={false} />
    </EntryForm>
  );
}
const nextStates = { RECEIVED: ["REPLIED", "ACCEPTED", "WAIVED"], REPLIED: ["ACCEPTED", "WAIVED"], ACCEPTED: ["DEDUCTED"] };
function StateForm({ actor: _, d: __, x, ...props }) {
  const { t } = props,
    list = nextStates[x.state].filter((k) => k !== "WAIVED" || !["WAITING", "RECOVERED"].includes(x.backState)),
    [state, choose] = useState(list[0]);
  return (
    <EntryForm
      {...props}
      title={t("New state")}
      save={(v, send) => send(`${api}/${x.id}/state`, { version: x.version, state, ...(state === "DEDUCTED" && { bill: v.bill, on: v.on }) })}
    >
      <p>
        <b>{x.reference}</b> · {x.words}
      </p>
      <label>
        {t("State")}
        <select name="state" value={state} onChange={(e) => choose(e.target.value)}>
          {list.map((k) => (
            <option key={k} value={k}>
              {t(clientPenaltyStates[k])}
            </option>
          ))}
        </select>
      </label>
      {state === "ACCEPTED" && <p className="siteNote">{t("An accepted penalty goes to Accounts once, as a cost of poor safety.")}</p>}
      {state === "DEDUCTED" && (
        <div className="sitePair">
          <label>
            {t("Our bill")}
            <input name="bill" required maxLength={80} />
          </label>
          <label>
            {t("Date")}
            <input name="on" type="date" required max={indiaDay(new Date())} />
          </label>
        </div>
      )}
    </EntryForm>
  );
}
function PassForm({ actor: _, d, x, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Pass on to the subcontractor")}
      press="Send for approval"
      save={(v, send) => send(`${api}/${x.id}/back-to-back`, { version: x.version, workOrderId: v.workOrderId, amountPaise: paise(v.amount), reason: v.reason })}
    >
      {x.proposal && (
        <p className="siteNote" data-proposal={x.proposal.why}>
          {t("Proposed party")}: <b>{x.proposal.party}</b> ({x.proposal.why})
        </p>
      )}
      <label>
        {t("Party")}
        <select name="workOrderId" required defaultValue={x.proposal?.workOrderId ?? ""}>
          <option value="">{t("Choose")}</option>
          {d.form.parties.map((p) => (
            <option key={p.workOrderId} value={p.workOrderId}>
              {p.name} ({p.reference})
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Amount")} (₹)
        <input name="amount" type="number" min="0.01" step="0.01" max={typed(x.amountPaise)} inputMode="decimal" required defaultValue={typed(x.amountPaise)} />
      </label>
      <Reason t={t} label="Why this party" least={5} />
      <p className="siteNote">{t("The Project Manager decides: full, a part or ours.")}</p>
    </EntryForm>
  );
}
function DecideForm({ actor: _, d: __, x, result, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(passOnResults[result])}
      press={result === "OURS" ? "It is our cost" : "Recover it"}
      save={(v, send) =>
        send(`${api}/${x.id}/back-to-back/decide`, {
          result,
          ...(result === "PART" && { amountPaise: paise(v.amount) }),
          ...(v.reason && { reason: v.reason }),
        })
      }
    >
      <p>
        <b>{x.party}</b> · {x.words}
      </p>
      {result === "FULL" && (
        <p className="penaltyAmount">
          <strong>{rupees(x.backPaise)}</strong>
          <span>{t("Draft debit note with the notice of the client")}</span>
        </p>
      )}
      {result === "PART" && (
        <label>
          {t("Amount")} (₹)
          <input name="amount" type="number" min="0.01" step="0.01" max={typed(x.backPaise - 1)} inputMode="decimal" required />
        </label>
      )}
      {result !== "FULL" && <Reason t={t} least={5} />}
    </EntryForm>
  );
}
