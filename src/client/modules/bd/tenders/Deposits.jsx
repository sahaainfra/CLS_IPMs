import { IndianRupee, Landmark, Receipt, Undo2 } from "lucide-react";
import { useState } from "react";
import { depositForms, tenderPath } from "../../../../shared/tenders";
import { bookWords, depositChips, depositKinds, depositPath, depositsPath, settlements } from "../../../../shared/tenderMoney";
import { todayIST } from "../../../../shared/today";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import DocLinkBar from "../../../platform/workdesk/DocLinkBar";
import { PageHeader, Toolbar } from "../../../platform/workdesk/PageHeader";
import { StepBar } from "../../../platform/workdesk/StepBar";
import { Card, Facts, StateWord, Word } from "../tenderParts";
import { Pages, useDesk, useTyped, Wait } from "./desk";
import { AskSheet, Entries, Entry, post, Proofs } from "./parts";
// The earnest money and the tender fees of all tenders, and one of them with its way from
// the request to the refund.
const refundWords = { HELD: "Held by the client", ...settlements },
  tones = { REFUND_DUE: "bad", REFUNDED: "good", FORFEITED: "bad", TO_SECURITY: "good" };
// One word for where a deposit stands: its approval, then the payment, then the refund.
const Stand = ({ d, t }) =>
  d.state !== "APPROVED" ? (
    <StateWord state={d.state} t={t} />
  ) : d.form === "EXEMPT" ? (
    <Word tone="good">{t("Exempt")}</Word>
  ) : !d.issuedOn ? (
    <Word>{t("To pay")}</Word>
  ) : d.refund ? (
    <Word tone={tones[d.refund]}>{t(refundWords[d.refund])}</Word>
  ) : (
    <Word tone="good">{t("Paid")}</Word>
  );
const left = (d, t) => d.daysLeft !== null && (d.daysLeft < 0 ? t("Expired") : t("{n} days left", { n: d.daysLeft }));
export default function Deposits(props) {
  return props.route.path === depositPath ? <Record {...props} /> : <Register {...props} />;
}
function Ageing({ money, t }) {
  const { data: d } = useServerData(true, "bd/emd/ageing", "", undefined, "", true);
  if (!d) return null;
  const most = Math.max(1, ...d.buckets.map((b) => b.paise));
  return (
    <Card name="ageing" title={t("Money held by clients")} icon={IndianRupee}>
      <div className="tdrHeld">
        <div>
          <small>{t("Held now")}</small>
          <strong>{money(d.heldPaise)}</strong>
          <small>{t("Tenders: {n}", { n: d.tenders })}</small>
          {d.guaranteePaise > 0 && <small>{t("Of this as bank guarantee: {amount}", { amount: money(d.guaranteePaise) })}</small>}
        </div>
        <div>
          <small>{t("Refund due")}</small>
          <strong>{money(d.duePaise)}</strong>
          <ul className="tdrAges">
            {d.buckets.map((b) => (
              <li key={b.key} data-bucket={b.key}>
                <span>{t("{range} days", { range: b.key })}</span>
                <progress max={most} value={b.paise} aria-label={t("{range} days", { range: b.key })} />
                <b>{money(b.paise)}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
function Register({ actor, route, go, scope }) {
  const { t, date, money } = useDesk({ actor, go, scope }),
    { status, search = "", page = "1" } = route.listParams,
    chip = Object.hasOwn(depositChips, status) ? status : "all",
    show = (part) => {
      const next = { status: chip, search, page: "1", ...part };
      go(depositsPath, "All", "", scope, Object.fromEntries(Object.entries(next).filter(([k, v]) => v && !(k === "page" && v === "1") && !(k === "status" && v === "all"))));
    },
    [typed, type] = useTyped(search, (words) => show({ search: words })),
    { data, error } = useServerData(true, "bd/emd", "", { chip, q: search.trim(), page, size: "25" }, "", true);
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("EMD and tender fees")} glyph={<IndianRupee />} parent={t("Tenders")} back={() => go("/tenders", "All", "", scope)} />
      <Ageing {...{ money, t }} />
      <Toolbar
        t={t}
        filterSheet={false}
        active={chip !== "all"}
        search={<input type="search" value={typed} maxLength={100} aria-label={t("Find a payment")} placeholder={t("Number, tender, client or bank")} onChange={(e) => type(e.target.value)} />}
        tabs={
          <DeskTabs label={t("EMD and tender fees")}>
            {Object.entries(depositChips).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={chip === key} onClick={() => show({ status: key })}>
                {t(label)}
                {data && <span className="tdrCount">{data.counts[key]}</span>}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <Entries empty={t("No payment here")}>
            {data.rows.map((d) => (
              <Entry
                key={d.id}
                id={d.reference}
                number={d.reference}
                more={d.tender}
                name={d.name}
                small={t(depositKinds[d.kind]) + " · " + t(depositForms[d.form])}
                end={
                  <>
                    <b className="num">{money(d.amountPaise)}</b>
                    <Stand d={d} t={t} />
                  </>
                }
                open={() => go(depositPath, "All", d.id, scope)}
                facts={[
                  d.instrumentNo && [t("Number of the paper"), d.instrumentNo],
                  [t("Bank"), d.bank],
                  d.validTo && [t("Valid until"), [date(d.validTo), left(d, t)].filter(Boolean).join(" · ")],
                  d.bucket && [t("Refund due"), date(d.refundDueOn) + " · " + t("{range} days", { range: d.bucket })],
                  !d.issuedOn && [t("Needed on"), date(d.neededOn)],
                  d.booked && [t("Accounts"), t(bookWords[d.booked])],
                ]}
              />
            ))}
          </Entries>
          <Pages page={data.page} turn={(n) => show({ page: String(n) })} t={t} />
        </>
      )}
    </div>
  );
}
// The way of a payment. A fee ends when it is paid, an exemption with its approval.
function wayOf(d) {
  const steps = ["Requested", "Approved"];
  if (d.form !== "EXEMPT") steps.push(d.kind === "FEE" ? "Paid" : "Issued");
  if (d.kind === "EMD" && d.form !== "EXEMPT") steps.push("Refund due", ["FORFEITED", "TO_SECURITY"].includes(d.refund) ? settlements[d.refund] : "Refunded");
  const at =
    d.state !== "APPROVED" ? 0 : d.form === "EXEMPT" ? 2 : !d.issuedOn ? 2 : d.kind === "FEE" ? 3 : d.refund === "HELD" ? 3 : d.refund === "REFUND_DUE" ? 4 : 5;
  return { steps, at };
}
function Record({ actor, route, go, scope, hasPath }) {
  const { t, date, money, moment } = useDesk({ actor, go, scope }),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { data: d, error } = useServerData(!!route.id, "bd/emd/" + encodeURIComponent(route.id), "", undefined, String(version), true),
    done = () => {
      show("");
      refresh((n) => n + 1);
    },
    way = d && wayOf(d);
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={d?.reference ?? t("EMD or tender fee")} glyph={<IndianRupee />} parent={t("EMD and tender fees")} back={() => go(depositsPath, "All", "", scope)} status={d && <Stand d={d} t={t} />} />
      {!d ? (
        <Wait error={route.id ? error : { state: "missing" }} t={t} />
      ) : (
        <>
          <section className="rateCard tdrTop">
            <p className="tdrWork">
              <b>{money(d.amountPaise)}</b> · {t(depositKinds[d.kind])} · {t(depositForms[d.form])}
            </p>
            <StepBar steps={way.steps.map((x) => t(x))} current={way.at} />
            {(d.canIssue || d.canSettle || d.canSend) && (
              <div className="rateFoot tdrActs">
                {d.canSend && (
                  <button type="button" className="primary" aria-haspopup="dialog" onClick={() => show("send")}>
                    {t("Send for approval")}
                  </button>
                )}
                {d.canIssue && (
                  <button type="button" className="primary" aria-haspopup="dialog" onClick={() => show("issue")}>
                    <Landmark size={15} aria-hidden="true" />
                    {t("Enter the payment")}
                  </button>
                )}
                {d.canSettle && (
                  <button type="button" className="rateAdd" aria-haspopup="dialog" onClick={() => show("settle")}>
                    <Undo2 size={15} aria-hidden="true" />
                    {t("Refund or other end")}
                  </button>
                )}
              </div>
            )}
          </section>
          <DocLinkBar type="TDR_EMD" id={d.id} actor={actor} go={go} scope={scope} />
          <div className="rateGrid">
            <div className="rateSide">
              <Card name="payment" title={t("The payment")} icon={Receipt}>
                <Facts
                  rows={[
                    [t("Paid to"), d.payee],
                    [t("Needed on"), date(d.neededOn)],
                    [t("Number of the paper"), d.instrumentNo],
                    [t("Bank"), d.bank],
                    [t("Date of the paper"), date(d.issuedOn)],
                    d.validTo && [t("Valid until"), date(d.validTo), left(d, t)],
                    d.refundDueOn && [t("Refund due"), date(d.refundDueOn), d.bucket && t("{range} days", { range: d.bucket })],
                    d.outcomeOn && [t(refundWords[d.refund]), date(d.outcomeOn), d.outcomeNote],
                    d.booked && [t("Accounts"), t(bookWords[d.booked])],
                  ]}
                />
                {d.state !== "DRAFT" && (
                  <div className="rateFoot">
                    <button type="button" className="rateAdd" onClick={() => go("/work/approvals", "All", d.id, d.filedUnder, { q: d.type })}>
                      {t("Open the approval")}
                    </button>
                  </div>
                )}
              </Card>
            </div>
            <div className="rateSide">
              {actor.permissions.includes("bd.emd.instrument") && d.form !== "EXEMPT" && (
                <Proofs {...{ actor, t }} title={t("The guarantee, draft or receipt")} photo="Photo of the paper" entityType="tdr_emd" entityId={d.id} projectId={d.filedUnder} kind="INSTRUMENT" canAttach={d.canAttach} />
              )}
              <Card name="tender" title={t("Tender")} icon={Receipt}>
                <Facts
                  rows={[
                    [t("Number"), d.tender],
                    [t("Name of work"), d.name],
                    [t("Client"), d.client],
                    [t("Bids close"), moment(d.submissionAt)],
                  ]}
                />
                {d.opensTender && hasPath(tenderPath) && (
                  <div className="rateFoot">
                    <button type="button" className="rateAdd" onClick={() => go(tenderPath, "All", d.tenderId, scope)}>
                      {t("Open the tender")}
                    </button>
                  </div>
                )}
              </Card>
            </div>
          </div>
          {sheet === "send" && (
            <AskSheet {...{ t, done }} title={t("Send for approval")} action={t("Send for approval")} close={() => show("")} save={(_v, key) => post("bd/deposits/" + d.id + "/submit", key)}>
              <p>{t("No money goes out before the last approval.")}</p>
            </AskSheet>
          )}
          {sheet === "issue" && <Issue {...{ d, t, done }} close={() => show("")} />}
          {sheet === "settle" && <Settle {...{ d, t, done }} close={() => show("")} />}
        </>
      )}
    </div>
  );
}
function Issue({ d, t, close, done }) {
  const guarantee = d.form === "BANK_GUARANTEE";
  return (
    <AskSheet
      {...{ t, close, done }}
      title={t("Enter the payment")}
      action={t("Save")}
      save={(v, key) => post("bd/deposits/" + d.id + "/issue", key, { instrumentNo: v("number"), bank: v("bank"), issuedOn: v("issued"), validTo: v("valid") })}
    >
      <label>
        {t("Number of the paper")}
        <input name="number" required maxLength={60} autoComplete="off" />
      </label>
      <label>
        {t("Bank")}
        <input name="bank" required={guarantee} maxLength={200} />
      </label>
      <div className="ratePair">
        <label>
          {t("Date of the paper")}
          <input name="issued" type="date" required defaultValue={todayIST()} max={todayIST()} />
        </label>
        <label>
          {t("Valid until")}
          <input name="valid" type="date" required={guarantee} />
        </label>
      </div>
      <p className="rateDecides">{t("After saving, the entry goes to Accounts. Add the photo of the paper on the record.")}</p>
    </AskSheet>
  );
}
function Settle({ d, t, close, done }) {
  const [what, choose] = useState(d.settlements.includes("REFUNDED") ? "REFUNDED" : d.settlements[0]);
  return (
    <AskSheet {...{ t, close, done }} title={t("Refund or other end")} action={t("Save")} save={(v, key) => post("bd/deposits/" + d.id + "/settle", key, { outcome: what, on: v("on"), note: v("note") })}>
      <fieldset className="tdrChoices">
        <legend>{t("What became of the money")}</legend>
        {Object.entries(settlements).map(([key, label]) => (
          <label key={key}>
            <input type="radio" name="outcome" value={key} checked={what === key} disabled={!d.settlements.includes(key)} onChange={() => choose(key)} />
            {t(label)}
          </label>
        ))}
      </fieldset>
      <label>
        {t(what === "REFUND_DUE" ? "Due back from" : "Date")}
        <input name="on" type="date" required defaultValue={todayIST()} min={d.issuedOn} max={what === "REFUND_DUE" ? undefined : todayIST()} />
      </label>
      {what !== "REFUND_DUE" && (
        <label>
          {t(what === "FORFEITED" ? "Why the client keeps the money" : "Note")}
          <textarea name="note" rows={2} maxLength={300} required={what === "FORFEITED"} />
        </label>
      )}
    </AskSheet>
  );
}
