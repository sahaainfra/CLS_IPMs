import { useState } from "react";
import {
  Check,
  FileText,
  History,
  ListChecks,
  Plus,
  Wallet,
} from "lucide-react";
import { complianceItems, skills } from "../../../shared/labour";
import { api } from "../../platform/api/client";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { money } from "./OrderList";
import { Row, Word } from "./labourParts";
const proofsTitle = "Monthly proofs",
  backTitle = "Send back",
  waiveTitle = "Waive";
// "Nov 2026" in the language of the reader.
const monthName = (p, dates) => dates(p + "-01").replace(/^0?1\s/, "");
const useMonth = ({ d, f }, month, rev) =>
  useServerData(
    true,
    "ctr/sub-compliance",
    d.project,
    { subcontractorId: f.id, ...(month && { month }) },
    String(rev),
  );
function EntryForm({ row, d, t, dates, actor, close, done }) {
  const [items, set] = useState(() =>
      Object.fromEntries(
        row.items.map((i) => [
          i.key,
          {
            state: i.state,
            reference: i.state === "MISSING" && !i.fileId ? "" : i.reference,
            fileId: i.fileId ?? "",
            file: null,
          },
        ]),
      ),
    ),
    [wages, pay] = useState(() =>
      (row.wages.length
        ? row.wages
        : [{ category: "", skill: "Unskilled", ratePaise: 0 }]
      ).map((w) => ({
        category: w.category,
        skill: w.skill,
        rate: w.ratePaise ? String(w.ratePaise / 100) : "",
      })),
    ),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const change = (k, more) => set((x) => ({ ...x, [k]: { ...x[k], ...more } })),
    edit = (i, more) =>
      pay((list) => list.map((w, k) => (k === i ? { ...w, ...more } : w)));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    fail("");
    const submit = e.nativeEvent.submitter?.value === "send";
    try {
      const body = {};
      for (const [k, x] of Object.entries(items)) {
        if (complianceItems[k].register && x.state !== "NA") continue;
        let fileId = x.fileId;
        if (x.file && x.state === "OK") {
          fileId = (
            await sendFile({
              file: x.file,
              owner: ownerKey(actor),
              key: crypto.randomUUID(),
              facts: { projectId: d.project, purpose: "OTHER" },
            })
          ).id;
          change(k, { fileId, file: null });
        }
        body[k] = {
          state: x.state,
          reference: x.reference,
          ...(fileId && { fileId }),
        };
      }
      await api("ctr/sub-compliance", {
        method: "POST",
        body: {
          projectId: d.project,
          subcontractorId: row.firmId,
          month: row.month,
          version: row.version,
          items: body,
          wages: wages
            .filter((w) => w.category.trim() && Number(w.rate) > 0)
            .map((w) => ({
              category: w.category.trim(),
              skill: w.skill,
              ratePaise: Math.round(Number(w.rate) * 100),
            })),
          submit,
        },
      });
      done();
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={proofsTitle} close={close} t={t}>
      <form className="jmsPage jmsStack noteForm" onSubmit={save}>
        <Row label={row.firm}>{monthName(row.month, dates)}</Row>
        {row.items.map((i) => {
          const x = items[i.key];
          return (
            <fieldset key={i.key} className="labourProof">
              <legend>{t(i.label)}</legend>
              <div className="labourLine">
                <label>
                  {t("State")}
                  <select
                    value={x.state}
                    onChange={(e) =>
                      change(i.key, { state: e.target.value, reference: "" })
                    }
                  >
                    {i.register ? (
                      <option value={i.state === "NA" ? "OK" : i.state}>
                        {t("As in the registration")}
                      </option>
                    ) : (
                      <>
                        <option value="OK">{t("OK")}</option>
                        <option value="MISSING">{t("Missing")}</option>
                      </>
                    )}
                    <option value="NA">{t("Not applicable")}</option>
                  </select>
                </label>
                {(x.state === "NA" || (x.state === "OK" && !i.register)) && (
                  <label>
                    {t(x.state === "NA" ? "Reason" : "Reference")}
                    <input
                      required
                      maxLength={200}
                      value={x.reference}
                      onChange={(e) =>
                        change(i.key, { reference: e.target.value })
                      }
                    />
                  </label>
                )}
              </div>
              {x.state === "OK" && !i.register && (
                <label>
                  {t(x.fileId ? "Change the file" : "File")}
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    required={!x.fileId && !x.file}
                    onChange={(e) =>
                      change(i.key, { file: e.target.files[0] ?? null })
                    }
                  />
                </label>
              )}
            </fieldset>
          );
        })}
        <fieldset className="labourProof">
          <legend>{t("Daily wages in the register")}</legend>
          {wages.map((w, i) => (
            <div className="labourLine three" key={i}>
              <label>
                {t("Category")}
                <input
                  value={w.category}
                  onChange={(e) => edit(i, { category: e.target.value })}
                />
              </label>
              <label>
                {t("Skill")}
                <select
                  value={w.skill}
                  onChange={(e) => edit(i, { skill: e.target.value })}
                >
                  {skills.map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Rate per day ₹")}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={w.rate}
                  onChange={(e) => edit(i, { rate: e.target.value })}
                />
              </label>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              pay((x) => [...x, { category: "", skill: "Unskilled", rate: "" }])
            }
          >
            <Plus size={16} aria-hidden="true" />
            {t("Add a category")}
          </button>
        </fieldset>
        {error && <p role="alert">{t(error)}</p>}
        <div className="noteActs">
          <button value="draft" disabled={busy}>
            {t("Save draft")}
          </button>
          <button value="send" className="primary" disabled={busy}>
            {t("Send for verification")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// Give a reason, and what goes with it, in one small form.
function Ask({ title, t, close, run, button, children = null }) {
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  return (
    <Overlay title={title} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const v = new FormData(e.currentTarget);
          lock(true);
          fail("");
          try {
            await run(v);
          } catch (x) {
            fail(x.message);
            lock(false);
          }
        }}
      >
        {children}
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} required maxLength={300} />
        </label>
        {error && <p role="alert">{t(error)}</p>}
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(button)}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
export function Compliance({ d, f, t, dates, actor }) {
  const [month, choose] = useState(""),
    [rev, bump] = useState(0),
    [popup, open] = useState(""),
    [busy, lock] = useState(false),
    [message, tell] = useState("");
  const { data, error } = useMonth({ d, f }, month, rev),
    row = data?.rows[0];
  if (!row)
    return (
      <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
    );
  const verify = async (body) => {
    await api("ctr/sub-compliance/" + row.id + "/verify", {
      method: "POST",
      body: { version: row.version, ...body },
    });
    open("");
    bump((n) => n + 1);
  };
  const missing = row.items.filter((i) => i.state === "MISSING").length;
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <div className="noteWho">
          <label className="labourMonth">
            <span className="visuallyHidden">{t("Month")}</span>
            <select
              aria-label={t("Month")}
              value={data.month}
              onChange={(e) => choose(e.target.value)}
            >
              {data.months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m, dates)}
                </option>
              ))}
            </select>
          </label>
          <Word
            t={t}
            text={row.status}
            good={row.status === "Verified"}
            bad={["Missing", "Sent back"].includes(row.status)}
          />
        </div>
        <DeskSection
          title={t("Monthly proofs")}
          icon={ListChecks}
          summary={missing ? t("{n} missing", { n: missing }) : null}
        >
          {row.items.map((i) => (
            <div className="noteRow labourItem" key={i.key}>
              <span>
                {t(i.label)}
                {i.reference && <small>{i.reference}</small>}
                {i.url && (
                  <a href={i.url} target="_blank" rel="noreferrer">
                    <FileText size={14} aria-hidden="true" />
                    {t("Open file")}
                  </a>
                )}
              </span>
              <Word
                t={t}
                text={i.word}
                good={i.state === "OK"}
                bad={i.state === "MISSING"}
              />
            </div>
          ))}
        </DeskSection>
      </section>
      <section className="noteCard">
        <DeskSection title={t("Follow-up")} icon={History}>
          <Row label={t("Due date")}>{dates(row.dueOn)}</Row>
          <Row label={t("Entered by")}>
            {row.entered ? row.entered.by + " · " + dates(row.entered.at) : "—"}
          </Row>
          <Row label={t("Verified by")}>
            {row.verified
              ? row.verified.by + " · " + dates(row.verified.at)
              : "—"}
          </Row>
          {row.remark && <p className="noteQuote">{row.remark}</p>}
        </DeskSection>
        <DeskSection title={t("Minimum wages")} icon={Wallet}>
          {!row.wages.length && (
            <p className="noteEmpty">{t("No daily wages entered")}</p>
          )}
          {row.wages.length > 0 && (
            <table className="noteLog">
              <thead>
                <tr>
                  <th>{t("Category")}</th>
                  <th className="num">{t("Rate")} ₹</th>
                  <th className="num">{t("Minimum")} ₹</th>
                </tr>
              </thead>
              <tbody>
                {row.wages.map((w, i) => (
                  <tr key={i}>
                    <td>
                      {w.category}
                      <small>
                        {t(w.skill)}
                        {w.word !== "OK" && " · " + t(w.word)}
                      </small>
                    </td>
                    <td className="num">{money(w.ratePaise)}</td>
                    <td className="num">{money(w.minimumPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="noteWords">
            {t(
              "HR confirms the minimum wages of the state in the labour rates.",
            )}
          </p>
        </DeskSection>
        {message && <p role="alert">{t(message)}</p>}
        {(row.canEnter || row.canVerify) && (
          <div className="noteActs three">
            {row.canEnter && (
              <button type="button" onClick={() => open("entry")}>
                {t(row.id ? "Change" : "Enter the proofs")}
              </button>
            )}
            {row.canVerify && (
              <>
                <button type="button" onClick={() => open("return")}>
                  {t("Send back")}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={async () => {
                    lock(true);
                    tell("");
                    try {
                      await verify({ action: "verify" });
                    } catch (x) {
                      tell(x.message);
                    } finally {
                      lock(false);
                    }
                  }}
                >
                  <Check size={16} aria-hidden="true" />
                  {t("Verify")}
                </button>
              </>
            )}
          </div>
        )}
      </section>
      {popup === "entry" && (
        <EntryForm
          {...{ row, d, t, dates, actor }}
          close={() => open("")}
          done={() => {
            open("");
            bump((n) => n + 1);
          }}
        />
      )}
      {popup === "return" && (
        <Ask
          title={backTitle}
          button="Send back"
          t={t}
          close={() => open("")}
          run={(v) => verify({ action: "return", reason: v.get("reason") })}
        />
      )}
    </div>
  );
}
const names = { MINWAGE: "Minimum wages", VERIFY: "Verification" },
  labelOf = (k) => complianceItems[k]?.label ?? names[k];
export function PaymentCheck({ d, f, t, dates, actor }) {
  const [rev, bump] = useState(0),
    [popup, open] = useState(null),
    [reading, read] = useState("");
  const { data, error } = useMonth({ d, f }, "", rev),
    p = data?.rows[0]?.payment;
  if (!p)
    return (
      <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
    );
  const refresh = () => bump((n) => n + 1),
    // A bank change and the registration itself are never waived.
    can = p.reasons.filter((x) => !x.waived && labelOf(x.code)),
    months = [...new Set(can.map((x) => x.month).filter(Boolean))];
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <div className="noteWho">
          <strong>{f.name}</strong>
          <small>{f.orders.map((o) => o.reference).join(", ")}</small>
        </div>
        <div className="noteBand">
          <div>
            <small>{t("Payment check")}</small>
            <strong>{t(p.word)}</strong>
          </div>
          <span aria-hidden="true">
            <Wallet size={28} />
          </span>
        </div>
        <DeskSection
          title={t("Reasons")}
          icon={ListChecks}
          count={p.reasons.length}
        >
          {!p.reasons.length && (
            <p className="noteEmpty">{t("Nothing holds a payment")}</p>
          )}
          {p.reasons.map((x, i) => (
            <div className="noteRow labourItem" key={i}>
              <span>
                {labelOf(x.code)
                  ? t(labelOf(x.code)) +
                    (x.month ? " · " + monthName(x.month, dates) : "")
                  : t(x.words)}
                {labelOf(x.code) && <small>{t(x.words.split(",")[0])}</small>}
              </span>
              {x.waived ? (
                <Word
                  t={t}
                  text="Waived until {date}"
                  values={{ date: dates(x.waived.until) }}
                />
              ) : (
                <Word t={t} text="Hold" bad />
              )}
            </div>
          ))}
        </DeskSection>
        {data.canWaive && months.length > 0 && (
          <div className="noteActs three">
            <button type="button" onClick={() => open({ month: months[0] })}>
              {t("Waive")}
            </button>
          </div>
        )}
      </section>
      <section className="noteCard">
        <DeskSection
          title={t("Waivers")}
          icon={History}
          count={p.waivers.length}
        >
          {!p.waivers.length && <p className="noteEmpty">{t("No waivers")}</p>}
          {p.waivers.map((w) => (
            <div className="noteEvent" key={w.id}>
              <b>
                {w.items.map((x) => t(x.label)).join(", ")} ·{" "}
                {monthName(w.month, dates)}
              </b>
              <small>
                {t(w.word)}
                {w.waitingWith && " · " + w.waitingWith}
                {" · "}
                {t("Until {date}", { date: dates(w.until) })}
              </small>
              <span>{w.reason}</span>
              <button
                type="button"
                onClick={() => read(reading === w.id ? "" : w.id)}
              >
                {t("Approval history")}
              </button>
              {w.mine && w.state === "RETURNED" && (
                <button
                  type="button"
                  onClick={() =>
                    open({
                      month: w.month,
                      id: w.id,
                      items: w.items.map((x) => x.key),
                    })
                  }
                >
                  {t("Change")}
                </button>
              )}
              {reading === w.id && (
                <ApprovalProtocol
                  docType="CTR_PAY_WAIVER"
                  docId={w.id}
                  language={actor.language}
                  onChange={refresh}
                />
              )}
            </div>
          ))}
          <p className="noteWords">
            {t(
              "A waiver needs the Project Manager and Finance, for one month and with an end date.",
            )}
          </p>
        </DeskSection>
      </section>
      {popup && (
        <Ask
          title={waiveTitle}
          button="Send for approval"
          t={t}
          close={() => open(null)}
          run={async (v) => {
            await api("ctr/sub-waivers" + (popup.id ? "/" + popup.id : ""), {
              method: popup.id ? "PATCH" : "POST",
              body: {
                projectId: d.project,
                subcontractorId: f.id,
                month: v.get("month") ?? popup.month,
                items: v.getAll("item"),
                endsOn: v.get("endsOn"),
                reason: v.get("reason"),
              },
            });
            open(null);
            refresh();
          }}
        >
          <label>
            {t("Month")}
            <select
              name="month"
              disabled={!!popup.id}
              value={popup.month}
              onChange={(e) => open({ ...popup, month: e.target.value })}
            >
              {[...new Set([popup.month, ...months])].map((m) => (
                <option key={m} value={m}>
                  {monthName(m, dates)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="labourProof">
            <legend>{t("Items")}</legend>
            {can
              .filter((x) => !x.month || x.month === popup.month)
              .map((x) => (
                <label className="labourTick" key={x.code}>
                  <input
                    type="checkbox"
                    name="item"
                    value={x.code}
                    defaultChecked={popup.items?.includes(x.code)}
                  />
                  {t(labelOf(x.code))}
                </label>
              ))}
          </fieldset>
          <label>
            {t("End date")}
            <input name="endsOn" type="date" min={d.today} required />
          </label>
        </Ask>
      )}
    </div>
  );
}
