// The client's paper as the Quantity Surveyor enters it (ERP-138): the paper first, then
// what the client took of each line and what it took off. The server works every total out.
import { useEffect, useState } from "react";
import { BadgeCheck, FileText, ListChecks, Plus, Route } from "lucide-react";
import { clientDeductionKinds, clientSteps } from "../../../shared/bill";
import { certNewPath, certsPath, deductionReasons, lineReasons } from "../../../shared/billCert";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, useSend } from "../qa/testParts";
import { money, milliOf, plain } from "./bookParts";
import { day, Timeline, Wait } from "./certParts";
import { LineRegister, TakenOff } from "./Certifications";
import { certText } from "./certWords";
import { Tiles, uploadPaper } from "./raParts";
const paiseOf = (rupees) => Math.round(Number(rupees) * 100),
  without = (all, key) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key));
export default function CertificationNew({ actor, go, route, scope }) {
  const t = certText(actor.language),
    phone = usePhone(),
    { data: d, error } = useServerData(!!route.id, "bill/certification-form", "", { billId: route.id }, route.id, true),
    back = () => go(certsPath, "All", "", d?.bill.projectId ?? scope);
  return (
    <div className="sitePage bookPage cbPage certPage">
      <PageHeader title={t("Record certification") + (d && !phone ? " · " + d.bill.reference : "")} parent={t("Certifications")} glyph={<BadgeCheck />} t={t} back={back} />
      {!route.id ? <Choose {...{ go, t }} project={scope && scope !== "all" ? scope : ""} /> : d ? <Entry key={route.id} {...{ actor, d, go, t }} /> : <Wait error={error} t={t} />}
    </div>
  );
}
// Without a bill: the bills that wait for a paper of the client.
function Choose({ go, project, t }) {
  const { data: d, error } = useServerData(true, "bill/certifications", "", { projectId: project || "all" }, "", true);
  if (!d) return <Wait error={error} t={t} />;
  return (
    <div className="siteScroll siteList">
      <section className="siteCard">
        <DeskSection title={t("Choose the bill")} icon={ListChecks} count={d.waiting.length}>
          {d.waiting.length ? (
            <ul className="siteRows">
              {d.waiting.map((b) => (
                <li key={b.id}>
                  <button type="button" className="workRow sitePick deskRow" data-waits={b.reference} onClick={() => go(certNewPath, "All", b.id, b.projectId)}>
                    <span>
                      <b>{b.reference}</b>
                      <b>{money(b.grossPaise)}</b>
                    </span>
                    <span className="bookEnd">
                      <span className="siteState">{t(clientSteps[b.clientState])}</span>
                      <small>
                        {t("Due")} {day(b.dueOn)}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="siteNote" role="status">
              {t("No bill is with the client")}
            </p>
          )}
        </DeskSection>
      </section>
    </div>
  );
}
// What the paper before this one said about the lines, as the first figures.
const startCuts = (d) =>
  Object.fromEntries(
    (d.before?.differences ?? []).map((x) => {
      const l = d.bill.lines.find((i) => i.id === x.itemId);
      return [
        x.itemId,
        {
          itemId: x.itemId,
          reason: x.reason,
          note: x.note ?? "",
          ncrNo: x.ncrNo ?? undefined,
          ...(l?.kind === "STAGE" ? { certifiedBp: x.certifiedBp ?? 0 } : l?.ratePaise ? { certifiedMilli: x.certifiedMilli ?? 0, certifiedRatePaise: x.certifiedRatePaise } : { certifiedPaise: x.certifiedPaise }),
        },
      ];
    }),
  );
function Entry({ actor, d, go, t }) {
  const phone = usePhone(),
    { bill } = d,
    [step, pick] = useState(d.steps.at(-1)?.step ?? "CERTIFIED"),
    [files, change] = useState([]),
    [head, set] = useState({ byName: "", on: "", docRef: "", note: "" }),
    [cuts, cut] = useState(() => startCuts(d)),
    [other, differ] = useState({}),
    [taken, take] = useState([]),
    [form, open] = useState(null),
    [{ view, error }, show] = useState({ view: null, error: null }),
    { busy, run, error: refused } = useSend(t),
    money_ = step !== "CHECKED",
    body = { billId: bill.id, items: Object.values(cuts), deductions: Object.values(other), clientDeductions: taken },
    asked = JSON.stringify(body);
  useEffect(() => {
    let on = true;
    api("bill/certifications/preview", { method: "POST", body: JSON.parse(asked) })
      .then((v) => on && show({ view: v, error: null }))
      .catch((e) => on && show((old) => ({ view: old.view, error: e })));
    return () => {
      on = false;
    };
  }, [asked]);
  const live = bill.lines.filter((l) => !l.held),
    certifiedOf = (l) => {
      const c = cuts[l.id];
      if (!c) return { certifiedPaise: l.amountPaise, difference: null };
      // The amount of a changed line is only shown here; the server works out its own.
      const paise =
        l.kind === "STAGE"
          ? Math.round((l.amountPaise * c.certifiedBp) / l.claimedBp)
          : l.ratePaise
            ? Math.round(((c.certifiedMilli ?? l.thisMilli) * (c.certifiedRatePaise ?? l.ratePaise)) / 1000)
            : c.certifiedPaise;
      return { certifiedPaise: paise, difference: c };
    },
    ready = files.length > 0 && head.byName.trim() && head.on && !error,
    save = (submit) =>
      run(
        async (send) =>
          send("bill/certifications", {
            ...(money_ ? body : { billId: bill.id }),
            stage: step,
            ...head,
            docRef: head.docRef || undefined,
            note: head.note || undefined,
            submit: submit && step === "CERTIFIED",
            fileId: await uploadPaper(actor, files, bill.projectId),
          }),
        (c) => go(certsPath, "All", c.id, bill.projectId),
      ),
    button = (
      <button key="save" type="button" className="primary" disabled={busy || !ready} data-save onClick={() => save(true)}>
        {t(step === "CERTIFIED" ? "Save and send for acceptance" : "Save")}
      </button>
    ),
    field = (key) => ({ value: head[key], onChange: (e) => set((old) => ({ ...old, [key]: e.target.value })) });
  return (
    <>
      <div className="siteScroll siteList" data-entry={bill.reference} data-step-chosen={step}>
        <section className="siteCard">
          <DeskSection title={t("The client's paper")} icon={FileText} summary={phone ? d.bill.reference : undefined}>
            <div className="certPaper">
              <FilePick {...{ actor, files, change, t }} projectId={bill.projectId} label="Attach it first: a photo or the PDF" many={false} />
            </div>
            <div className="siteForm certHead">
              <label>
                {t("Step")}
                <select value={step} onChange={(e) => pick(e.target.value)}>
                  {d.steps.map((s) => (
                    <option key={s.step} value={s.step}>
                      {t(clientSteps[s.step]) + (s.by.length ? " · " + s.by.join(", ") : "")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Signed by")}
                <input maxLength={200} required {...field("byName")} />
              </label>
              <label>
                {t("Date of the paper")}
                <input type="date" min={bill.submittedOn} max={d.today} required {...field("on")} />
              </label>
              <label>
                {t("Number of the document")}
                <input maxLength={80} {...field("docRef")} />
              </label>
            </div>
            {!phone && (
              <div className="siteButtons">
                {button}
                {!ready && <small>{t("Attach the paper, and enter who signed it and when")}</small>}
              </div>
            )}
          </DeskSection>
        </section>
        {money_ && (
          <>
            {error && <ApiState error={error} t={t} />}
            {refused}
            <Tiles
              list={[
                [t("Submitted"), money(bill.grossPaise)],
                [t("Certified"), money(view?.certifiedPaise)],
                [t("Difference"), money(view ? bill.grossPaise - view.certifiedPaise : null), view && view.certifiedPaise < bill.grossPaise ? "bad" : undefined],
                [t("Net certified"), money(view?.netPaise)],
              ]}
            />
            {view?.bigDifference && (
              <p className="siteWarn" role="note">
                {t("The difference is above ₹1,00,000.00 or 2 %. The Billing Manager writes a note first.")}
              </p>
            )}
            <section className="siteCard">
              <DeskSection title={t("Item by item")} icon={ListChecks} count={live.length}>
                {d.before && (
                  <p className="siteNote">
                    {t("The first figures are those of")} {d.before.reference} ({t(clientSteps[d.before.stage])})
                  </p>
                )}
                <LineRegister
                  lines={live.map((l) => ({ ...l, ...certifiedOf(l) }))}
                  t={t}
                  tool={(l) => (
                    <span className="certTools">
                      <button type="button" className="siteView" data-cut-line={l.code} onClick={() => open({ line: l })}>
                        {t(cuts[l.id] ? "Change" : "Certified at less")}
                      </button>
                      {cuts[l.id] && (
                        <button type="button" className="siteView" onClick={() => cut((all) => without(all, l.id))}>
                          {t("Certified in full")}
                        </button>
                      )}
                    </span>
                  )}
                />
              </DeskSection>
            </section>
            {view && (
              <TakenOff
                deductions={view.deductions}
                differences={view.deductionDifferences}
                clientDeductions={view.clientDeductions}
                t={t}
                tool={(r) =>
                  r.penalty ? (
                    r.word === "EXPECTED_NOT_DEDUCTED" ? (
                      <button type="button" className="siteView" data-take={r.penalty.sourceNo ?? r.penalty.reference} onClick={() => take([...taken, { deductionId: r.penalty.deductionId, amountPaise: r.penalty.expectedPaise }])}>
                        {t("The client took it")}
                      </button>
                    ) : (
                      <button type="button" className="siteView" onClick={() => take(taken.filter((_, i) => i !== view.clientDeductions.indexOf(r.penalty)))}>
                        {t("Take it out")}
                      </button>
                    )
                  ) : r.cut ? (
                    <button type="button" className="siteView" onClick={() => differ((all) => without(all, r.id))}>
                      {t("The same as ours")}
                    </button>
                  ) : (
                    <button type="button" className="siteView" data-other={r.id} onClick={() => open({ deduction: r })}>
                      {t("Another figure")}
                    </button>
                  )
                }
                more={
                  <div className="siteButtons">
                    <button type="button" onClick={() => open({ fresh: true })}>
                      <Plus size={15} aria-hidden="true" />
                      {t("A deduction that we did not expect")}
                    </button>
                  </div>
                }
              />
            )}
          </>
        )}
        {!money_ && refused}
        <section className="siteCard">
          <DeskSection title={t("Steps of the client")} icon={Route}>
            <Timeline steps={d.timeline} go={go} projectId={bill.projectId} t={t} />
          </DeskSection>
        </section>
      </div>
      {phone && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
      {form?.line && <LineForm l={form.line} old={cuts[form.line.id]} ncrs={d.ncrs} t={t} close={() => open(null)} done={(c) => (cut((all) => ({ ...all, [c.itemId]: c })), open(null))} />}
      {form?.deduction && (
        <EntryForm
          title={form.deduction.name}
          press="Take it over"
          close={() => open(null)}
          done={(x) => (differ((all) => ({ ...all, [x.key]: x })), open(null))}
          t={t}
          save={async (v) => ({ key: form.deduction.id, amountPaise: paiseOf(v.amount), reason: v.reason, note: v.note })}
        >
          <p className="siteNote">
            {t("By the contract")} {money(form.deduction.ours)}
          </p>
          <Amount name="amount" label="Amount that the client took" t={t} />
          <Why reasons={deductionReasons} t={t} />
        </EntryForm>
      )}
      {form?.fresh && (
        <EntryForm
          title={t("A deduction that we did not expect")}
          press="Take it over"
          close={() => open(null)}
          done={(x) => (take((all) => [...all, x]), open(null))}
          t={t}
          save={async (v) => ({ kind: v.kind, description: v.description, sourceNo: v.sourceNo || undefined, amountPaise: paiseOf(v.amount) })}
        >
          <p className="siteNote">{t("It goes into the list of the client's deductions with this paper, and the Project Manager decides it.")}</p>
          <label>
            {t("What the client deducts")}
            <select name="kind">
              {Object.entries(clientDeductionKinds)
                .filter(([k]) => !["SAFETY_PENALTY", "COMPENSATION_FOR_DELAY"].includes(k))
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("What it is for")}
            <textarea name="description" rows={2} maxLength={500} required />
          </label>
          <div className="sitePair">
            <Amount name="amount" label="Amount" t={t} />
            <label>
              {t("Number of the client")}
              <input name="sourceNo" maxLength={60} />
            </label>
          </div>
          <p className="siteNote">{t("A safety penalty and a compensation for delay are entered in Deductions first, with their own papers.")}</p>
        </EntryForm>
      )}
    </>
  );
}
const Amount = ({ name, label, value = undefined, most = undefined, t }) => (
  <label>
    {t(label)} (₹)
    <input name={name} type="number" inputMode="decimal" min="0" step="0.01" max={most} defaultValue={value} required />
  </label>
);
const Why = ({ reasons, old = null, t }) => (
  <>
    <label>
      {t("Reason of the client")}
      <select name="reason" defaultValue={old?.reason}>
        {Object.entries(reasons).map(([k, label]) => (
          <option key={k} value={k}>
            {t(label)}
          </option>
        ))}
      </select>
    </label>
    <label>
      {t("In words, as on the paper")}
      <textarea name="note" rows={2} maxLength={500} required defaultValue={old?.note} />
    </label>
  </>
);
// One line that the client certified at less: a stage by its share, an item by its quantity
// and its rate, a line without a rate by the amount.
function LineForm({ l, old, ncrs, close, done, t }) {
  const stage = l.kind === "STAGE",
    rated = !stage && !!l.ratePaise;
  return (
    <EntryForm
      title={[l.code, l.description].filter(Boolean).join(" · ")}
      press="Take it over"
      {...{ close, done, t }}
      save={async (v) => {
        const milli = rated ? milliOf(v.quantity) : null,
          rate = rated ? paiseOf(v.rate) : null;
        if (rated && milli === null) throw Error("Check the quantity");
        return {
          itemId: l.id,
          ...(stage ? { certifiedBp: Math.round(Number(v.share) * 100) } : rated ? { certifiedMilli: milli, ...(rate !== l.ratePaise && { certifiedRatePaise: rate }) } : { certifiedPaise: paiseOf(v.amount) }),
          reason: v.reason,
          note: v.note,
          ncrNo: v.ncrNo || undefined,
        };
      }}
    >
      <p className="siteNote">
        {t("Submitted")} {money(l.amountPaise)}
      </p>
      {stage ? (
        <label>
          {t("Certified share (%)")}
          <input name="share" type="number" inputMode="decimal" min="0" max={l.claimedBp / 100} step="0.01" required defaultValue={old ? old.certifiedBp / 100 : ""} />
        </label>
      ) : rated ? (
        <div className="sitePair">
          <label>
            {t("Certified quantity")} ({l.unit})
            <input name="quantity" inputMode="decimal" required defaultValue={plain(old?.certifiedMilli ?? l.thisMilli)} />
          </label>
          <Amount name="rate" label="Certified rate" value={(old?.certifiedRatePaise ?? l.ratePaise) / 100} most={l.ratePaise / 100} t={t} />
        </div>
      ) : (
        <Amount name="amount" label="Certified amount" value={old ? old.certifiedPaise / 100 : undefined} most={l.amountPaise / 100} t={t} />
      )}
      <Why reasons={lineReasons} old={old} t={t} />
      {ncrs.length > 0 && (
        <label>
          {t("It waits for this NCR")}
          <select name="ncrNo" defaultValue={old?.ncrNo ?? ""}>
            <option value="">{t("No NCR")}</option>
            {ncrs.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      <p className="siteNote">{t("What is left is carried forward. It comes back into the next bill when its reason is gone.")}</p>
    </EntryForm>
  );
}
