// The short forms of one incident. Every step is taken online.
import { useState } from "react";
import { incidentKinds } from "../../../shared/hse";
import { actionKinds, costParts } from "../../../shared/hseIncidents";
import { isoOf, localNow } from "../qa/contractParts";
import { EntryForm, FilePick, uploadAll } from "../qa/testParts";
import { Facts, rupees, shortDay } from "../site/deskParts";
import { milliOf } from "./checkParts";
import { keyed, MoreRows } from "./riskParts";
// "450.50" as paise, or undefined where nothing is typed.
const paise = (text) => {
    const milli = milliOf(text);
    return milli === null ? undefined : milli / 10;
  },
  typed = (n) => (n ? (n / 100).toFixed(2) : "");
const Money = ({ name, label, value = undefined, needed = false, t }) => (
  <label>
    {t(label)}, ₹
    <input name={name} inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" required={needed} defaultValue={typed(value)} />
  </label>
);
const Words = ({ name, label, value = "", needed = false, rows = 2, most = 500, t }) => (
  <label>
    {t(label)}
    <textarea name={name} rows={rows} required={needed} maxLength={most} defaultValue={value ?? ""} />
  </label>
);
const at = (d, step) => `hse/incidents/${d.id}/${step}`;
const Classify = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={`${t("Take it up")} · ${d.reference}`} save={(v, send) => send(at(d, "classify"), { version: d.version, kind: v.kind })}>
      <p>{d.words}</p>
      <label>
        {t("What it is")}
        <select name="kind" defaultValue={d.kind}>
          {Object.entries(incidentKinds).map(([k, words]) => (
            <option key={k} value={k}>
              {t(words)}
            </option>
          ))}
        </select>
      </label>
      <p className="siteNote">{t("A lost-time injury or a fatality stops every permit at the place")}</p>
    </EntryForm>
  );
};
const Investigate = ({ d, ...props }) => {
  const { t } = props,
    [whys, why] = useState(keyed(d.whys.map((words) => ({ words })))),
    [times, time] = useState(keyed(d.timeline.map((x) => ({ at: localNow(x.at), words: x.words })))),
    [people, say] = useState(keyed(d.statements)),
    serious = ["LTI", "FATALITY"].includes(d.kind);
  return (
    <EntryForm
      {...props}
      wide
      title={`${t("Investigation")} · ${d.reference}`}
      save={(v, send) =>
        send(at(d, "investigation"), {
          version: d.version,
          cause: v.cause || undefined,
          lesson: v.lesson || undefined,
          whys: whys.map((x) => x.words),
          timeline: times.map((x) => ({ at: isoOf(x.at), words: x.words })),
          statements: people.map(({ who, words }) => ({ who, words })),
          ...(serious && v.lostDays !== "" && { lostDays: Number(v.lostDays) }),
        })
      }
    >
      <MoreRows rows={times} change={time} empty={{ at: localNow(d.happenedAt), words: "" }} add="Add a time" legend="What happened when" t={t}>
        {(x, set) => (
          <div className="sitePair">
            <label>
              {t("Time")}
              <input type="datetime-local" required value={x.at} onChange={(e) => set({ at: e.target.value })} />
            </label>
            <label>
              {t("What happened")}
              <input required maxLength={300} value={x.words} onChange={(e) => set({ words: e.target.value })} />
            </label>
          </div>
        )}
      </MoreRows>
      <MoreRows rows={people} change={say} empty={{ who: "", words: "" }} add="Add a statement" legend="Statements" t={t}>
        {(x, set) => (
          <>
            <label>
              {t("Who said it")}
              <input required maxLength={120} value={x.who} onChange={(e) => set({ who: e.target.value })} />
            </label>
            <label>
              {t("What was said")}
              <textarea required rows={2} maxLength={1000} value={x.words} onChange={(e) => set({ words: e.target.value })} />
            </label>
          </>
        )}
      </MoreRows>
      <MoreRows rows={whys} change={(next) => why(next.slice(0, 5))} empty={{ words: "" }} add="Ask why again" legend="Why, up to five times" t={t}>
        {(x, set, n) => (
          <label>
            {t("Why")} {n + 1}
            <input required maxLength={300} value={x.words} onChange={(e) => set({ words: e.target.value })} />
          </label>
        )}
      </MoreRows>
      <Words name="cause" label="Cause" value={d.cause} needed rows={3} most={2000} t={t} />
      <Words name="lesson" label="What every site learns from it" value={d.lesson} most={1000} t={t} />
      {serious && (
        <label>
          {t("Days lost")}
          <input name="lostDays" type="number" inputMode="numeric" min="0" max="10000" defaultValue={d.lostDays ?? ""} />
        </label>
      )}
    </EntryForm>
  );
};
const Lift = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={`${t("Lift the stop")} · ${d.reference}`} press="Lift the stop" save={(v, send) => send(at(d, "lift"), { version: d.version, note: v.note })}>
      <p>
        <b>{t("Cause")}</b>: {d.cause}
      </p>
      <Words name="note" label="Why the work may go on" needed rows={3} t={t} />
      <p className="siteNote">{t("The permits stay suspended until the Safety Engineer checks the place again")}</p>
    </EntryForm>
  );
};
const Action = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={t("Add an action")} save={(v, send) => send(at(d, "actions"), { words: v.words, kind: v.kind, ownerId: v.ownerId, dueOn: v.dueOn })}>
      <Words name="words" label="What is to be done" needed t={t} />
      <label>
        {t("Type")}
        <select name="kind">
          {Object.entries(actionKinds).map(([k, words]) => (
            <option key={k} value={k}>
              {t(words)}
            </option>
          ))}
        </select>
      </label>
      <div className="sitePair">
        <label>
          {t("Who does it")}
          <select name="ownerId" required defaultValue="">
            <option value="">{t("Choose")}</option>
            {d.owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Until when")}
          <input name="dueOn" type="date" required min={d.today} />
        </label>
      </div>
    </EntryForm>
  );
};
const Finish = ({ d: _, action, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={t("Action done")} save={(v, send) => send(`hse/incident-actions/${action.id}/done`, { note: v.note })}>
      <p>{action.words}</p>
      <Words name="note" label="What was done" needed rows={3} t={t} />
    </EntryForm>
  );
};
// One paper after the other, with the slip that the office gave back.
const Papers = ({ actor, d, ...props }) => {
  const { t } = props,
    [rows, change] = useState(
      keyed([...d.statutory, ...d.papersMissing.map((r) => ({ ruleId: r.id, form: r.form }))]).map((p) => ({ dueOn: null, sentOn: null, ackNo: null, files: [], ...p })),
    );
  return (
    <EntryForm
      {...props}
      wide
      title={`${t("State forms and insurance")} · ${d.reference}`}
      save={async (v, send) => {
        const statutory = [];
        for (const p of rows)
          statutory.push({ ruleId: p.ruleId, form: p.form, dueOn: p.dueOn || null, sentOn: p.sentOn || null, ackNo: p.ackNo || null, fileId: p.files.length ? (await uploadAll(actor, p.files))[0] : (p.fileId ?? null) });
        return send(at(d, "investigation"), {
          version: d.version,
          statutory,
          insurer: v.insurer || undefined,
          insuranceClaim: v.claim || undefined,
          ...(v.receivable && { insurancePaise: paise(v.receivable) }),
        });
      }}
    >
      <MoreRows rows={rows} change={change} empty={{ form: "", dueOn: "", sentOn: "", ackNo: "", files: [] }} add="Add a form" legend="Forms of the state" t={t}>
        {(p, set) => (
          <>
            <label>
              {t("Form")}
              <input required maxLength={200} value={p.form} readOnly={!!p.ruleId} onChange={(e) => set({ form: e.target.value })} />
            </label>
            <div className="sitePair">
              <label>
                {t("Last day")}
                <input type="date" value={p.dueOn ?? ""} onChange={(e) => set({ dueOn: e.target.value })} />
              </label>
              <label>
                {t("Sent on")}
                <input type="date" max={d.today} value={p.sentOn ?? ""} onChange={(e) => set({ sentOn: e.target.value })} />
              </label>
            </div>
            <label>
              {t("Number of the acknowledgement")}
              <input maxLength={80} value={p.ackNo ?? ""} onChange={(e) => set({ ackNo: e.target.value })} />
            </label>
            <FilePick {...{ actor, t }} projectId={d.projectId} files={p.files} change={(files) => set({ files })} many={false} label={p.fileId ? "Another file of the acknowledgement" : "Acknowledgement"} />
          </>
        )}
      </MoreRows>
      <label>
        {t("Insurer")}
        <input name="insurer" maxLength={120} defaultValue={d.insurer ?? ""} />
      </label>
      <div className="sitePair">
        <label>
          {t("Claim number")}
          <input name="claim" maxLength={80} defaultValue={d.insuranceClaim ?? ""} />
        </label>
        <Money name="receivable" label="To come from the insurer (memo)" value={d.insurancePaise} t={t} />
      </div>
    </EntryForm>
  );
};
const Cost = ({ d, ...props }) => {
  const { t } = props,
    hidden = d.hasCost && d.costs === undefined;
  return (
    <EntryForm
      {...props}
      title={`${t("Cost")} · ${d.reference}`}
      save={(v, send) => send(at(d, "investigation"), { version: d.version, costs: Object.fromEntries(Object.keys(costParts).map((k) => [k, paise(v[k]) ?? 0])), wbsCode: v.wbs || undefined })}
    >
      {hidden && <p className="siteNote">{t("A cost is entered already. What you write takes its place")}</p>}
      {Object.entries(costParts).map(([k, label]) => (
        <Money key={k} name={k} label={label} value={d.costs?.[k]} t={t} />
      ))}
      <label>
        {t("WBS code")}
        <input name="wbs" required maxLength={60} defaultValue={d.wbsCode ?? ""} placeholder={d.projectId + ".04.002"} />
      </label>
      <p className="siteNote">{t("It goes to Accounts once, when the Safety Manager and the Project Manager close the incident")}</p>
    </EntryForm>
  );
};
const AskBack = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={t("Ask it back from the party")} press="Send" save={(v, send) => send(at(d, "backcharge"), { version: d.version, amountPaise: paise(v.amount), clause: v.clause })}>
      <p>{d.party}</p>
      <Money name="amount" label="Amount" needed value={d.costPaise} t={t} />
      <Words name="clause" label="Clause of the contract that allows it" needed most={200} t={t} />
      <p className="siteNote">{t("The Project Manager decides. Then the Quantity Surveyor has a draft debit note")}</p>
    </EntryForm>
  );
};
// Yes or no with the reason, on the closure or on the back-charge.
const Decision = ({ title, facts, path, body = {}, ...props }) => {
  const { t } = props,
    [yes, say] = useState(true);
  return (
    <EntryForm {...props} title={title} press={yes ? "Approve" : "Send back"} save={(v, send) => send(path, { ...body, action: yes ? "approve" : "reject", comment: v.comment || undefined })}>
      <Facts rows={facts} />
      <label>
        {t("Decision")}
        <select name="action" value={yes ? "yes" : "no"} onChange={(e) => say(e.target.value === "yes")}>
          <option value="yes">{t("Approve")}</option>
          <option value="no">{t("Send back")}</option>
        </select>
      </label>
      <Words name="comment" label={yes ? "Remark" : "Reason"} needed={!yes} t={t} />
    </EntryForm>
  );
};
const Decide = ({ d, ...props }) => (
  <Decision
    {...props}
    title={`${props.t("Decide on the closure")} · ${d.reference}`}
    path={at(d, "closure/decide")}
    facts={[
      [props.t("Cause"), d.cause],
      [props.t("Actions"), `${d.actions.filter((a) => a.doneAt).length} / ${d.actions.length}`],
      [props.t("Cost"), d.costPaise ? rupees(d.costPaise) : null],
      [props.t("When"), shortDay(d.happenedAt.slice(0, 10))],
    ]}
  />
);
const DecideBack = ({ d, ...props }) => (
  <Decision
    {...props}
    title={`${props.t("Decide on the back-charge")} · ${d.reference}`}
    path={at(d, "backcharge/decide")}
    body={{ version: d.version }}
    facts={[
      [props.t("Party"), d.party],
      [props.t("Amount"), d.backPaise ? rupees(d.backPaise) : null],
      [props.t("Clause"), d.back?.clause],
    ]}
  />
);
const Close = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm {...props} title={`${t("Send for closure")} · ${d.reference}`} press="Send" save={(_, send) => send(at(d, "closure"), {})}>
      <p>{t("The Safety Manager and the Project Manager close it. A lost-time injury goes to the Project Director too")}</p>
    </EntryForm>
  );
};
const forms = { classify: Classify, investigate: Investigate, lift: Lift, action: Action, finish: Finish, papers: Papers, cost: Cost, askBack: AskBack, decide: Decide, decideBack: DecideBack, close: Close };
/** @param {any} props */
export function IncidentForm({ what, ...props }) {
  const Form = forms[what];
  return <Form {...props} />;
}
