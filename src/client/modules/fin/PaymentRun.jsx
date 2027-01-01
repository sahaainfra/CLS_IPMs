import { Banknote, ClipboardCheck, FileText, Hourglass, ListChecks, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  holdLabels,
  lastFour,
  leftWords,
  payModes,
  priorities,
  priorityOrder,
  runStates,
  runTones,
} from "../../../shared/payments";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useSend } from "../proc/parts";
import { Badge } from "./Payables";
import { DueWord, Figures, FormSheet, Reason, ownWords, paise } from "./Payments";
import { finText, fullDate } from "./words";
// One payment run: its lines by priority, what is held with its word, the steps
// of the approval with the one-time code, and the release by a third person.
const api = "fin/payments/";
const Code = ({ t }) => (
  <label>
    {t("One-time code")}
    <input
      name="code"
      required
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
    />
  </label>
);
const lineTone = { PAID: "good", RETURNED: "bad" };
export function PaymentRun({ actor, id, back }) {
  const lang = actor.language,
    t = finText(lang),
    phone = usePhone(),
    wide = !usePhone(899),
    [version, refresh] = useState(0),
    [sheet, open] = useState(null),
    [print, show] = useState(null),
    { busy, send, error: wrong } = useSend(api, t),
    own = useSend("", t),
    { data: r, error } = useServerData(true, api + "proposals/" + id, "", {}, String(version), true),
    done = () => {
      open(null);
      refresh((n) => n + 1);
    };
  if (!r)
    return (
      <div className="accPage payPage prunPage">
        <PageHeader title={t("Payment run")} parent={t("Payments")} t={t} glyph={<Banknote />} back={back} />
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
      </div>
    );
  const root = "proposals/" + r.id,
    button = (key, label, onClick, primary = false) => (
      <button key={key} type="button" className={primary ? "primary" : undefined} disabled={busy} onClick={onClick}>
        {t(label)}
      </button>
    ),
    all = [
      r.approval.approve && button("approve", "Approve with code", () => open({ kind: "approve" }), true),
      r.can.release && button("release", "Release", () => open({ kind: "release" }), true),
      r.can.submit && button("submit", "Send for approval", () => send(root + "/submit", "POST", {}, done), true),
      r.approval.taskId && button("return", "Send back", () => open({ kind: "return" })),
      r.approval.taskId && button("reject", "Reject", () => open({ kind: "reject" })),
      r.approval.instanceId &&
        button("withdraw", "Withdraw", () =>
          own.send("workflow/instances/" + r.approval.instanceId + "/withdraw", "POST", { action: "withdraw", comment: "" }, done),
        ),
      r.can.edit && button("advance", "Add an advance", () => open({ kind: "advance" })),
      r.can.discard && button("discard", "Discard the draft", () => send(root + "/discard", "POST", {}, back)),
      r.can.file && (
        <a key="file" className="prunFile" href={"/api/v1/" + api + root + "/bank-file"} download>
          {t("Bank file")}
        </a>
      ),
    ].filter(Boolean),
    bar = phone && all.length > 0,
    groups = priorityOrder
      .map((k) => [k, r.lines.filter((l) => l.priority === k)])
      .filter(([, list]) => list.length),
    rest = [...r.held, ...r.left],
    shared = { r, lang, t, open, show };
  return (
    <div className="accPage payPage prunPage payBill" data-run={r.number}>
      <PageHeader
        title={phone ? r.number : t("Payment run") + " · " + r.number}
        parent={t("Payments")}
        t={t}
        glyph={<Banknote />}
        back={back}
        primary={bar ? null : all.find((x) => x.props.className === "primary") || null}
        secondary={bar ? null : <>{all.filter((x) => x.props.className !== "primary")}</>}
      />
      <section className="accCard payTitle">
        <span>
          <small>{say(lang, "Payment run for {date}", { date: fullDate(r.payOn) })}</small>
          <b className="payBig" data-figure="total">
            {cash(r.totalPaise)}
          </b>
          <small>
            {[
              say(lang, "{n} lines", { n: r.lines.length, count: r.lines.length }),
              say(lang, "{n} held", { n: r.held.length }),
              say(lang, "cash limit {amount}", { amount: cash(r.limitPaise) }),
            ].join(" · ")}
          </small>
        </span>
        <Badge tone={runTones[r.state]}>{t(runStates[r.state])}</Badge>
      </section>
      {wide && (
        <Figures
          t={t}
          rows={[
            ["Proposed", cash(r.totalPaise)],
            ["Within cash limit", t(r.withinLimit ? "Yes" : "No"), r.withinLimit ? "good" : "bad"],
            ["Held", r.held.length, r.held.length ? "wait" : undefined],
            [
              "Not proposed",
              r.late.length,
              r.late.length ? "bad" : undefined,
              r.late.length ? say(lang, "{name} came in after", { name: r.late[0].partnerName }) : null,
            ],
          ]}
        />
      )}
      {!sheet && (wrong || own.error)}
      {r.problems.length > 0 && (
        <div className="accCard payNotes prunStop" role="status">
          <p>
            <TriangleAlert size={16} aria-hidden="true" /> <b>{t("This came up since the proposal")}</b>
          </p>
          {r.problems.map((p) => (
            <p key={p.lineId + p.words}>
              {p.no} · {p.name}: {ownWords(lang, p.words)}
            </p>
          ))}
        </div>
      )}
      <div className="paySplit">
        <div className="payStack">
          <section className="accCard">
            <DeskSection title={t("Lines by priority")} icon={ListChecks} count={r.lines.length}>
              {wide ? <LineTable {...shared} groups={groups} /> : <LineList {...shared} groups={groups} />}
            </DeskSection>
          </section>
          {rest.length > 0 && (
            <section className="accCard">
              <DeskSection title={t("Held and left out")} icon={Hourglass} count={rest.length}>
                <ul className="accLevels payReceipts prunRows">
                  {rest.map((h) => (
                    <li key={h.kind + h.source + h.sourceId} data-held={h.no}>
                      <span>
                        <b>{h.partnerName}</b>
                        <small>
                          {h.no}
                          {h.about && " · " + ownWords(lang, h.about)}
                        </small>
                        {h.words && <small>{ownWords(lang, h.words)}</small>}
                        <span className="prunActs">
                          <Badge tone={h.kind === "HELD" ? "bad" : "wait"}>
                            {t((h.kind === "HELD" ? holdLabels : leftWords)[h.key])}
                          </Badge>
                        </span>
                      </span>
                      <span className="payEnd">
                        <b className="postMoney">{cash(h.amountPaise)}</b>
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
          {r.late.length > 0 && (
            <section className="accCard">
              <DeskSection title={t("Came in after the proposal")} icon={FileText} count={r.late.length}>
                <ul className="accLevels payReceipts prunRows">
                  {r.late.map((x) => (
                    <li key={x.source + x.id} data-late={x.no}>
                      <span>
                        <small className="prunKind">{t(priorities[x.priority])}</small>
                        <b>{x.partnerName}</b>
                        <small>{x.no}</small>
                        <span className="prunActs">
                          <DueWord {...{ row: x, lang, t }} />
                          {r.can.edit && (
                            <button
                              type="button"
                              className="prunSmall"
                              disabled={busy}
                              onClick={() =>
                                send(root + "/lines", "POST", { source: x.source, sourceId: x.id }, done)
                              }
                            >
                              {t("Add to payment run")}
                            </button>
                          )}
                        </span>
                      </span>
                      <span className="payEnd">
                        <b className="postMoney">{cash(x.readyPaise)}</b>
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
        </div>
        <div className="payStack">
          <section className="accCard">
            <DeskSection title={t("Details")} icon={FileText}>
              <dl className="payFacts">
                {[
                  ["Made by", r.maker],
                  ["Project", r.projects.join(", ")],
                  ["Our bank account", r.bank ? r.bank.bank + " · " + lastFour(r.bank.last4) : t("Blocked")],
                  ["Paid by", t(payModes[r.mode])],
                  ["Cheques left", r.cheques && r.cheques.left + (r.cheques.next ? " · " + say(lang, "next {no}", { no: r.cheques.next }) : "")],
                  ["Released by", r.releasedBy && r.releasedBy + " · " + fullDate(r.releasedOn)],
                ]
                  .filter(([, v]) => v)
                  .map(([label, v]) => (
                    <div key={label}>
                      <dt>{t(label)}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
              {r.state !== "RELEASED" && (
                <p className="accNote prunNote">
                  {t("The run is released by a third person: not the maker and not who approved it.")}
                </p>
              )}
            </DeskSection>
          </section>
          {r.sent && (
            <section className="accCard">
              <DeskSection title={t("Approval")} icon={ClipboardCheck}>
                <ApprovalProtocol
                  key={"approval" + version}
                  docType={r.docType}
                  docId={r.id}
                  language={lang}
                  onChange={done}
                  quiet
                />
              </DeskSection>
            </section>
          )}
        </div>
      </div>
      {bar && (
        <PhoneActionBar t={t} note={r.number + " · " + cash(r.totalPaise)}>
          {all}
        </PhoneActionBar>
      )}
      {sheet && (
        <Sheet
          key={sheet.kind}
          {...{ r, sheet, t, busy, error: wrong, send, done, root, close: () => open(null) }}
        />
      )}
      {print && (
        <PrintSheet
          path={api + print.id + "/" + print.kind}
          fileName={print.no.replaceAll("/", "-") + "-" + print.kind + ".pdf"}
          language={lang}
          close={() => show(null)}
          t={t}
        />
      )}
    </div>
  );
}
function LineActions({ r, l, t, open, show }) {
  /** @type {any[][]} */
  const acts = [
    r.can.edit && l.source !== "PO_ADVANCE" && ["Change the amount", () => open({ kind: "amount", line: l })],
    (r.can.edit || r.can.drop) && ["Take out", () => open({ kind: "drop", line: l })],
    r.can.clear && l.state === "PAID" && !l.clearedOn && l.paidPaise > 0 && ["Enter the UTR", () => open({ kind: "clear", line: l })],
    r.can.returned && l.state === "PAID" && l.paidPaise > 0 && ["Returned by the bank", () => open({ kind: "returned", line: l })],
    r.state === "RELEASED" && ["Advice", () => show({ id: l.id, no: l.number, kind: "advice" })],
    r.state === "RELEASED" && ["Voucher", () => show({ id: l.id, no: l.number, kind: "voucher" })],
  ].filter(Boolean);
  return (
    acts.length > 0 && (
      <span className="prunActs">
        {acts.map(([label, run]) => (
          <button key={label} type="button" className="prunSmall" onClick={run}>
            {t(label)}
          </button>
        ))}
      </span>
    )
  );
}
const LineWord = ({ r, l, lang, t }) =>
  r.state === "RELEASED" ? (
    <Badge tone={lineTone[l.state]}>{t(l.stateWord)}</Badge>
  ) : (
    <DueWord row={{ ...l, lateDays: l.dueOn && l.dueOn < r.payOn ? Math.round((Date.parse(r.payOn) - Date.parse(l.dueOn)) / 864e5) : 0 }} {...{ lang, t }} />
  );
const lineNotes = (l, lang, t) =>
  [
    l.why,
    l.recoveredPaise > 0 && say(lang, "{amount} of an advance is taken back", { amount: cash(l.recoveredPaise) }),
    l.tdsPaise > 0 && "TDS " + cash(l.tdsPaise),
    l.chequeNo && say(lang, "Cheque {no}", { no: l.chequeNo }),
    l.reference && t("Reference") + " " + l.reference,
    l.returnReason,
  ].filter(Boolean);
function LineTable({ r, groups, lang, t, open, show }) {
  return (
    <div className="accTable payTable">
      <table>
        <thead>
          <tr>
            <th>{t("Priority")}</th>
            <th>{t("Party")}</th>
            <th>{t("Bill")}</th>
            <th className="num">{t("Amount")}</th>
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {groups.flatMap(([k, list]) =>
            list.map((l, i) => (
              <tr key={l.id} data-line={l.no}>
                <th scope="row">{i === 0 && t(priorities[k])}</th>
                <td>
                  {l.partnerName}
                  <small>
                    {l.ifsc + " · " + lastFour(l.last4)}
                  </small>
                </td>
                <td>
                  {l.no}
                  <small>
                    {l.about && ownWords(lang, l.about) + " · "}
                    <span className="prunKeep">{l.project}</span>
                  </small>
                  {lineNotes(l, lang, t).map((x) => (
                    <small key={x}>{x}</small>
                  ))}
                </td>
                <td className="num postMoney">{cash(l.paidPaise)}</td>
                <td>
                  <LineWord {...{ r, l, lang, t }} />
                  <LineActions {...{ r, l, t, open, show }} />
                </td>
              </tr>
            )),
          )}
          <tr className="postTotal">
            <th scope="row" colSpan={3}>
              {t("Total")}
            </th>
            <td className="num postMoney">{cash(r.totalPaise)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
function LineList({ r, groups, lang, t, open, show }) {
  return (
    <ul className="accLevels payReceipts prunRows">
      {groups.flatMap(([k, list]) =>
        list.map((l) => (
          <li key={l.id} data-line={l.no}>
            <span>
              <small className="prunKind">{t(priorities[k])}</small>
              <b>{l.partnerName}</b>
              <small>
                {l.no}
                {l.about && " · " + ownWords(lang, l.about)}
              </small>
              {lineNotes(l, lang, t).map((x) => (
                <small key={x}>{x}</small>
              ))}
              <span className="prunActs">
                <LineWord {...{ r, l, lang, t }} />
              </span>
              <LineActions {...{ r, l, t, open, show }} />
            </span>
            <span className="payEnd">
              <b className="postMoney">{cash(l.paidPaise)}</b>
            </span>
          </li>
        )),
      )}
    </ul>
  );
}
function Sheet({ r, sheet, t, busy, error, send, done, root, close }) {
  const { kind, line: l } = sheet,
    { data: orders } = useServerData(kind === "advance", api + "orders", "", { projectId: r.projects.length === 1 ? r.projects[0] : "all" }, "", true),
    lineRoot = l && root + "/lines/" + l.id,
    name = l && (
      <p className="accNote">
        {l.partnerName} · {l.no} · {cash(l.paidPaise)}
      </p>
    ),
    code = {
      help: "The code of your authenticator. It works once.",
      body: <Code t={t} />,
    };
  const forms = {
    approve: {
      ...code,
      title: "Approve with code",
      label: "Approve",
      run: (f) => send(root + "/approve", "POST", { action: "approve", code: f.code }, done),
    },
    release: {
      ...code,
      title: "Release",
      help:
        r.mode === "CHEQUE"
          ? "The cheques get their numbers and the payment enters the books. This application pays nobody."
          : "The bank file can be downloaded after the release, and the payment enters the books. This application sends nothing to the bank.",
      label: "Release",
      run: (f) => send(root + "/release", "POST", { code: f.code }, done),
    },
    return: {
      title: "Send back",
      help: "The maker corrects the run and sends it again",
      label: "Send back",
      body: <Reason t={t} />,
      run: (f) => send(root + "/approve", "POST", { action: "return", comment: f.reason }, done),
    },
    reject: {
      title: "Reject",
      help: "The run ends here. Its bills can go into another run",
      label: "Reject",
      body: <Reason t={t} />,
      run: (f) => send(root + "/approve", "POST", { action: "reject", comment: f.reason }, done),
    },
    amount: {
      title: "Change the amount",
      help: "A part can be paid now. The rest stays owed.",
      label: "Save",
      body: (
        <>
          {name}
          <label>
            {t("Amount (₹)")}
            <input type="number" name="amount" required min="0.01" step="0.01" defaultValue={l && l.settledPaise / 100} />
          </label>
          <label>
            {t("What it is for")}
            <input name="about" maxLength={200} defaultValue={l?.about} />
          </label>
        </>
      ),
      run: (f) => send(lineRoot, "PUT", { amountPaise: paise(f.amount), about: f.about }, done),
    },
    drop: {
      title: "Take out",
      help: "The bill stays owed and can go into the next run.",
      label: "Take out",
      body: (
        <>
          {name}
          {r.can.drop && <Reason t={t} />}
        </>
      ),
      run: (f) => send(lineRoot + "/drop", "POST", { reason: f.reason }, done),
    },
    clear: {
      title: "Enter the UTR",
      help: "From the statement of the bank.",
      label: "Save",
      body: (
        <>
          {name}
          <label>
            {t("UTR or cheque number")}
            <input name="reference" required minLength={6} maxLength={40} defaultValue={l?.chequeNo ?? ""} />
          </label>
          <label>
            {t("Date")}
            <input type="date" name="day" required min={r.releasedOn} defaultValue={r.releasedOn} />
          </label>
        </>
      ),
      run: (f) => send("lines/" + l.id + "/clear", "POST", f, done),
    },
    returned: {
      title: "Returned by the bank",
      help: "The payment is reversed in the books and the bill is owed again.",
      label: "Reverse the payment",
      body: (
        <>
          {name}
          <label>
            {t("Date")}
            <input type="date" name="day" required min={r.releasedOn} defaultValue={r.releasedOn} />
          </label>
          <Reason t={t} />
        </>
      ),
      run: (f) => send("lines/" + l.id + "/return", "POST", f, done),
    },
    advance: {
      title: "Add an advance",
      help: "An advance on an approved order. TDS is cut at the payment, and the next bills give the advance back.",
      label: "Add",
      body: (
        <>
          <label>
            {t("Order")}
            <select name="orderId" required>
              {(orders?.orders ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.reference} · {o.supplier}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Amount (₹)")}
            <input type="number" name="amount" required min="1" step="0.01" />
          </label>
        </>
      ),
      run: (f) =>
        send(root + "/lines", "POST", { source: "PO_ADVANCE", orderId: f.orderId, amountPaise: paise(f.amount) }, done),
    },
  };
  const f = forms[kind];
  return (
    <FormSheet heading={f.title} help={f.help} label={f.label} run={f.run} {...{ close, t, busy, error }}>
      {f.body}
    </FormSheet>
  );
}
