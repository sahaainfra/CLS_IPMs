import { ArrowLeftRight, Scale } from "lucide-react";
import { useState } from "react";
import {
  transferKinds,
  transferStates,
  transferType,
} from "../../../../shared/finCentres";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { fullDate } from "../words";
import { Loaded, money, monthWord, State } from "./parts";
// The cost that moves between projects, and the clearing between them, which
// comes to zero at the end of every month.
const tones = { APPROVED: "good", REJECTED: "bad", RETURNED: "bad" };
export function Transfers({ scope, month, lang, t }) {
  const [version, refresh] = useState(0),
    [shown, show] = useState(null),
    [form, edit] = useState(null),
    // A phone reads. The paper is written on a wider screen.
    phone = usePhone(699),
    page = useServerData(
      true,
      "fin/centre-transfers",
      "",
      { projectId: scope || "all", month },
      String(version),
      true,
    ),
    reload = () => refresh((n) => n + 1);
  return (
    <Loaded of={page} t={t}>
      {(d) => {
        const open = d.rows.find((r) => r.id === shown);
        return (
          <>
            {d.clearing && (
              <section className="accCard centreClear" data-clearing>
                <span>
                  <small>
                    {say(lang, "Clearing between projects on {date}", {
                      date: fullDate(d.clearing.day),
                    })}
                  </small>
                  <b className="postMoney">{money(d.clearing.paise)}</b>
                </span>
                <State tone={d.clearing.clear ? "good" : "bad"}>
                  {t(d.clearing.clear ? "Zero, as it must be" : "Not zero")}
                </State>
              </section>
            )}
            <section className="accCard">
              <DeskSection
                title={t("Cost moved between projects")}
                icon={ArrowLeftRight}
                count={d.rows.length}
              >
                {d.canCreate && !phone && (
                  <div className="centreClear">
                    <span className="accNote">
                      {t(
                        "A machine that was moved, or people who worked for the other project",
                      )}
                    </span>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => edit({})}
                    >
                      {t("Move a cost")}
                    </button>
                  </div>
                )}
                {!d.rows.length ? (
                  <p className="accNote centreEmpty">
                    {t("No cost was moved between projects")}
                  </p>
                ) : (
                  <ul className="accRows">
                    {d.rows.map((r) => (
                      <li key={r.id} data-transfer={r.number}>
                        <button
                          type="button"
                          className="workRow accPick"
                          aria-haspopup="dialog"
                          onClick={() => show(r.id)}
                        >
                          <span>
                            <b>
                              {r.from} → {r.to}
                            </b>
                            <small>
                              {[r.number, monthWord(r.month, lang), r.what]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            <span className="centreLine">
                              <b className="postMoney">{money(r.amountPaise)}</b>
                              <State tone={tones[r.state]}>
                                {t(transferStates[r.state])}
                              </State>
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </DeskSection>
            </section>
            {open && (
              <Overlay title={open.number} close={() => show(null)} t={t}>
                <div className="accAbout">
                  <dl className="centreFacts">
                    {[
                      ["What was moved", t(transferKinds[open.kind]) + " · " + open.what],
                      ["From", open.from + " · " + open.wbsCode],
                      ["To", open.to + " · " + open.toWbsCode],
                      ["Month", monthWord(open.month, lang)],
                      ["Cost code", open.costCode],
                      ["Amount", money(open.amountPaise)],
                      ["Reason", open.reason],
                      ["In the books", open.journal ?? t("Not posted yet")],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{t(k)}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {open.mine && open.state === "RETURNED" && !phone && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        edit(open);
                        show(null);
                      }}
                    >
                      {t("Correct and send again")}
                    </button>
                  )}
                  <ApprovalProtocol
                    docType={transferType}
                    docId={open.id}
                    language={lang}
                    maker={
                      open.state === "RETURNED"
                        ? { resubmit: () => (edit(open), show(null)), withdraw: () => {} }
                        : undefined
                    }
                    onChange={reload}
                  />
                </div>
              </Overlay>
            )}
            {form && (
              <Form
                old={form.id ? form : null}
                close={() => edit(null)}
                done={() => {
                  edit(null);
                  reload();
                }}
                {...{ month, lang, t }}
              />
            )}
          </>
        );
      }}
    </Loaded>
  );
}
function Form({ old, close, done, month, lang, t }) {
  const choices = useServerData(true, "fin/centre-transfers/choices"),
    { busy, send, error } = useSend("fin/centre-transfers", t),
    [f, put] = useState(() => ({
      kind: old?.kind ?? "STAFF",
      from: old?.from ?? "",
      to: old?.to ?? "",
    })),
    set = (more) => put((x) => ({ ...x, ...more }));
  return (
    <Overlay title={t("Move a cost")} close={close} t={t}>
      <Loaded of={choices} t={t}>
        {(c) => {
          const place = (code) => c.projects.find((p) => p.code === code),
            /** @param {any} [extra] */
            pick = (label, name, options, extra = {}) => (
              <label key={label + (extra.again ?? "")}>
                {t(label)}
                <select name={name} required defaultValue={old?.[name] ?? ""} {...extra.own}>
                  <option value="">{t("Choose")}</option>
                  {options.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            ),
            projects = c.projects.map((p) => [p.code, p.name]),
            works = (code) => (place(code)?.works ?? []).map((w) => [w, w]);
          return (
            <form
              className="accForm centreForm"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(new FormData(e.currentTarget));
                send(
                  old ? "/" + old.id : "",
                  old ? "PUT" : "POST",
                  {
                    ...v,
                    kind: f.kind,
                    projectId: f.from,
                    toProjectId: f.to,
                    amountPaise: Math.round(Number(v.amount) * 100),
                    ...(old && { version: old.version }),
                  },
                  done,
                );
              }}
            >
              {pick("What was moved", "kind", Object.entries(transferKinds).map(([k, v]) => [k, t(v)]), { own: {
                value: f.kind,
                defaultValue: undefined,
                onChange: (e) => set({ kind: e.target.value }),
              } })}
              <label>
                {t("Month")}
                <input
                  type="month"
                  name="month"
                  required
                  defaultValue={old?.month ?? month}
                />
              </label>
              {pick("From", "from", projects, { own: {
                value: f.from,
                defaultValue: undefined,
                disabled: !!old,
                onChange: (e) => set({ from: e.target.value }),
              } })}
              {pick("To", "to", projects.filter(([k]) => k !== f.from), { own: {
                value: f.to,
                defaultValue: undefined,
                onChange: (e) => set({ to: e.target.value }),
              } })}
              {pick("Work that gives", "wbsCode", works(f.from), { again: f.from })}
              {pick("Work that takes", "toWbsCode", works(f.to), { again: f.to })}
              {f.kind === "MACHINE" ? (
                pick(
                  "Machine",
                  "machineId",
                  [f.from, f.to].flatMap((p) =>
                    (place(p)?.machines ?? []).map((m) => [m.id, m.name]),
                  ),
                )
              ) : (
                <label>
                  {t("Who worked there")}
                  <input
                    name="person"
                    required
                    minLength={3}
                    maxLength={120}
                    defaultValue={old?.kind === "STAFF" ? old.what : ""}
                  />
                </label>
              )}
              {pick(
                "Cost code",
                "costCode",
                c.costCodes.map((x) => [x.code, x.code + " · " + t(x.name)]),
              )}
              <label>
                {t("Amount (₹)")}
                <input
                  name="amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={old ? old.amountPaise / 100 : ""}
                />
              </label>
              <label className="centreWide">
                {t("Reason")}
                <textarea
                  name="reason"
                  rows={2}
                  required
                  minLength={10}
                  maxLength={500}
                  defaultValue={old?.reason ?? ""}
                />
              </label>
              <div className="centreWide">{error}</div>
              <button type="submit" className="primary centreWide" disabled={busy}>
                <Scale size={16} aria-hidden="true" /> {t("Send for approval")}
              </button>
            </form>
          );
        }}
      </Loaded>
    </Overlay>
  );
}
