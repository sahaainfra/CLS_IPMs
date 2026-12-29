import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  formats,
  gstPan,
  gstStateNames,
  gstinStates,
  holderOf,
  msmeCategories,
  partnerAccountTypes,
  partnerPapers,
} from "../../../../shared/partners";
import { todayIST } from "../../../../shared/today";
import { api } from "../../../platform/api/client";
import { Overlay } from "../../../platform/shell/ShellParts";
import { Failed, PickPaper, sendPapers, useSend } from "./parts";
const hundredths = (v) => (v === "" ? null : Math.round(Number(v) * 100)),
  plain = (v) => (v == null ? "" : String(v / 100));
const Buttons = ({ close, busy, label, t }) => (
  <div className="noteActs">
    <button type="button" onClick={close}>
      {t("Close")}
    </button>
    <button className="primary" disabled={busy}>
      {t(label)}
    </button>
  </div>
);
const Reason = ({ value = "", t, label = "Reason of the change" }) => (
  <label>
    {t(label)}
    <textarea
      name="reason"
      rows={2}
      required
      minLength={5}
      maxLength={200}
      defaultValue={value}
    />
  </label>
);
const Choice = ({
  name = undefined,
  value,
  set,
  list,
  t,
  empty = false,
  label,
}) => (
  <label>
    {t(label)}
    <select
      name={name}
      value={value}
      required={!empty}
      onChange={(e) => set(e.target.value)}
    >
      <option value="" disabled={!empty}>
        {t("Choose")}
      </option>
      {Object.entries(list).map(([k, words]) => (
        <option key={k} value={k}>
          {t(words)}
        </option>
      ))}
    </select>
  </label>
);
// The tax details of a partner. Everything that is sent goes to the approval.
export function StatutoryForm({ d, actor, t, close, done, change = null }) {
  const now = change?.form.statutory ?? d.statutory,
    on = d.options,
    [f, put] = useState({
      legalName: now.legalName || d.partner.name,
      pan: now.pan,
      tan: now.tan,
      companyNo: now.companyNo,
    }),
    [gstins, list] = useState(now.gstins),
    [msme, setMsme] = useState({
      no: "",
      category: "",
      certifiedOn: "",
      ...now.msme,
    }),
    [ldc, setLdc] = useState({
      no: "",
      section: "",
      from: "",
      to: "",
      ...now.ldc,
      rate: plain(now.ldc?.rateBp),
      limit: plain(now.ldc?.limitPaise),
    }),
    [picked, pick] = useState({}),
    { busy, error, fail, send } = useSend(done),
    holder = holderOf(f.pan.toUpperCase());
  const set = (key) => (e) => put({ ...f, [key]: e.target.value }),
    gst = (i, more) =>
      list(gstins.map((g, n) => (n === i ? { ...g, ...more } : g)));
  function submit(e) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason")).trim(),
      pan = f.pan.trim().toUpperCase();
    // Seen here before any paper is sent.
    if (
      pan &&
      gstins.some((g) => gstPan(g.gstin.trim().toUpperCase()) !== pan)
    )
      return fail("The PAN inside the GSTIN is not the PAN of the partner");
    send(async (key) => {
      const papers = await sendPapers(actor, d.partner.project, picked),
        { rate, limit, no, section, from, to } = ldc,
        body = {
          projectId: d.partner.project,
          reason,
          version: change?.version,
          statutory: {
            ...f,
            gstins: gstins.map(({ gstin, tradeName, status, checkedOn }) => ({
              gstin,
              tradeName,
              status,
              checkedOn,
            })),
            msme: on.msme_flag ? msme : null,
            ldc:
              on.ldc_tracking && (no || rate || limit || from || to)
                ? {
                    no,
                    section,
                    from,
                    to,
                    rateBp: hundredths(rate),
                    limitPaise: hundredths(limit),
                  }
                : null,
            documents: { ...now.documents, ...papers },
          },
        };
      return change
        ? api("mdm/partner-changes/" + change.id, { method: "PUT", body, key })
        : api("mdm/partners/" + d.partner.code + "/statutory", {
            method: "PUT",
            body,
            key,
          });
    });
  }
  return (
    <Overlay
      title={t("Change tax details") + " · " + d.partner.name}
      close={close}
      t={t}
    >
      <form className="jmsPage jmsStack noteForm partnerForm" onSubmit={submit}>
        <fieldset>
          <legend>{t("PAN")}</legend>
          <div className="partnerFields">
            <label>
              {t("PAN")}
              <input
                value={f.pan}
                onChange={set("pan")}
                maxLength={10}
                autoCapitalize="characters"
                required={on.pan_required}
              />
              <small>{holder ? t(holder) : t("Ten letters and figures")}</small>
            </label>
            <label>
              {t("Legal name as on PAN")}
              <input
                value={f.legalName}
                onChange={set("legalName")}
                maxLength={200}
              />
            </label>
            <label>
              {t("TAN")}
              <input
                value={f.tan}
                onChange={set("tan")}
                maxLength={10}
                autoCapitalize="characters"
              />
              <small>{t("When they deduct tax from us")}</small>
            </label>
            <label>
              {t("CIN or LLPIN")}
              <input
                value={f.companyNo}
                onChange={set("companyNo")}
                maxLength={21}
                autoCapitalize="characters"
              />
              <small>{t("For a company or an LLP")}</small>
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>{t("GST registrations")}</legend>
          {gstins.map((g, i) => (
            <div className="partnerRepeat" key={i}>
              <div className="partnerFields">
                <label>
                  {t("GSTIN")}
                  <input
                    value={g.gstin}
                    onChange={(e) => gst(i, { gstin: e.target.value })}
                    maxLength={15}
                    autoCapitalize="characters"
                    required
                  />
                  <small>
                    {gstStateNames[g.gstin.slice(0, 2)] ??
                      t("The first two figures are the state")}
                  </small>
                </label>
                <label>
                  {t("Trade name")}
                  <input
                    value={g.tradeName}
                    onChange={(e) => gst(i, { tradeName: e.target.value })}
                    maxLength={200}
                  />
                </label>
                <Choice
                  label="GSTIN status"
                  value={g.status}
                  set={(status) => gst(i, { status })}
                  list={gstinStates}
                  t={t}
                />
                <label>
                  {t("GSTIN checked on")}
                  <input
                    type="date"
                    max={todayIST()}
                    value={g.checkedOn}
                    onChange={(e) => gst(i, { checkedOn: e.target.value })}
                  />
                </label>
              </div>
              <button
                type="button"
                className="partnerDrop"
                onClick={() => list(gstins.filter((_, n) => n !== i))}
              >
                <Trash2 size={16} aria-hidden="true" />
                {t("Remove")}
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              list([
                ...gstins,
                { gstin: "", tradeName: "", status: "ACTIVE", checkedOn: "" },
              ])
            }
          >
            <Plus size={16} aria-hidden="true" />
            {t("Add a GSTIN")}
          </button>
        </fieldset>
        {on.msme_flag && (
          <fieldset>
            <legend>{t("MSME")}</legend>
            <div className="partnerFields">
              <label>
                {t("Udyam number")}
                <input
                  value={msme.no}
                  onChange={(e) => setMsme({ ...msme, no: e.target.value })}
                  maxLength={19}
                  autoCapitalize="characters"
                />
              </label>
              <Choice
                empty
                label="MSME category"
                value={msme.category}
                set={(category) => setMsme({ ...msme, category })}
                list={msmeCategories}
                t={t}
              />
              <label>
                {t("Date of the Udyam certificate")}
                <input
                  type="date"
                  max={todayIST()}
                  value={msme.certifiedOn}
                  onChange={(e) =>
                    setMsme({ ...msme, certifiedOn: e.target.value })
                  }
                />
              </label>
            </div>
          </fieldset>
        )}
        {on.ldc_tracking && (
          <fieldset>
            <legend>{t("Lower deduction certificate")}</legend>
            <div className="partnerFields">
              <label>
                {t("Certificate number")}
                <input
                  value={ldc.no}
                  onChange={(e) => setLdc({ ...ldc, no: e.target.value })}
                  maxLength={40}
                />
              </label>
              <label>
                {t("Section")}
                <select
                  value={ldc.section}
                  onChange={(e) => setLdc({ ...ldc, section: e.target.value })}
                >
                  <option value="">{t("Choose")}</option>
                  {d.sections.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Rate")} %
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  value={ldc.rate}
                  onChange={(e) => setLdc({ ...ldc, rate: e.target.value })}
                />
              </label>
              <label>
                {t("Limit amount")} ₹
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={ldc.limit}
                  onChange={(e) => setLdc({ ...ldc, limit: e.target.value })}
                />
              </label>
              {[
                ["from", "Valid from"],
                ["to", "Valid to"],
              ].map(([k, label]) => (
                <label key={k}>
                  {t(label)}
                  <input
                    type="date"
                    value={ldc[k]}
                    onChange={(e) => setLdc({ ...ldc, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <small>{t("Confirm with tax adviser")}</small>
          </fieldset>
        )}
        <fieldset>
          <legend>{t("Papers")}</legend>
          {Object.entries(partnerPapers)
            .filter(
              ([key]) =>
                (key !== "udyam" || on.msme_flag) &&
                (key !== "lower" || on.ldc_tracking),
            )
            .map(([key, label]) => (
              <PickPaper
                key={key}
                label={label}
                has={!!now.documents?.[key]}
                picked={picked[key]}
                pick={(photo) => pick({ ...picked, [key]: photo })}
                projectId={d.partner.project}
                {...{ actor, t }}
              />
            ))}
        </fieldset>
        <Reason value={change?.reason} t={t} />
        <Failed t={t} words={error} />
        <Buttons {...{ close, busy, t }} label="Send for approval" />
      </form>
    </Overlay>
  );
}
export function BankForm({ d, actor, t, close, done, change = null }) {
  const held = change?.form.bank,
    [f, put] = useState({
      holder: held?.holder ?? "",
      ifsc: held?.ifsc ?? "",
      bank: held?.bank ?? "",
      branch: held?.branch ?? "",
      type: held?.type ?? "",
      number: "",
      again: "",
      primary: held?.primary ?? true,
    }),
    [known, tell] = useState(null),
    [picked, pick] = useState(/** @type {Record<string, any>} */ ({})),
    { busy, error, fail, send } = useSend(done);
  const set = (key) => (e) => put({ ...f, [key]: e.target.value });
  // The branch is read from the IFSC master when the master has it.
  async function branch(ifsc) {
    put((x) => ({ ...x, ifsc }));
    tell(null);
    if (!formats.ifsc.test(ifsc.toUpperCase())) return;
    try {
      const found = await api("mdm/ifsc/" + ifsc.toUpperCase());
      tell(!!found.bank);
      if (found.bank)
        put((x) => ({ ...x, bank: found.bank, branch: found.branch }));
    } catch {
      tell(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason")).trim();
    if (f.number !== f.again)
      return fail("The two account numbers are not the same");
    if (!picked.proof && !held?.proof)
      return fail("Attach the cancelled cheque or the bank letter");
    send(async (key) => {
      const { proof } = await sendPapers(actor, d.partner.project, picked),
        { number, again, ...rest } = f,
        body = {
          projectId: d.partner.project,
          reason,
          version: change?.version,
          bank: {
            ...rest,
            proof: proof ?? held.proof,
            ...(number && { accountNumber: number }),
          },
        };
      return change
        ? api("mdm/partner-changes/" + change.id, { method: "PUT", body, key })
        : api("mdm/partners/" + d.partner.code + "/banks", {
            method: "POST",
            body,
            key,
          });
    });
  }
  const digits = {
    inputMode: /** @type {"numeric"} */ ("numeric"),
    pattern: "[0-9]{9,18}",
    maxLength: 18,
    autoComplete: "off",
    required: !held,
    placeholder: held ? "•••• " + held.last4 : undefined,
  };
  return (
    <Overlay
      title={t("New bank account") + " · " + d.partner.name}
      close={close}
      t={t}
    >
      <form className="jmsPage jmsStack noteForm partnerForm" onSubmit={submit}>
        <div className="partnerFields">
          <label>
            {t("Account holder")}
            <input
              value={f.holder}
              onChange={set("holder")}
              maxLength={200}
              required
            />
          </label>
          <Choice
            label="Type of account"
            value={f.type}
            set={(type) => put({ ...f, type })}
            list={partnerAccountTypes}
            t={t}
          />
          <label>
            {t("Account number")}
            <input
              name="number"
              value={f.number}
              onChange={set("number")}
              {...digits}
            />
          </label>
          <label>
            {t("Account number again")}
            <input
              name="again"
              value={f.again}
              onChange={set("again")}
              {...digits}
            />
          </label>
          <label>
            {t("IFSC")}
            <input
              name="ifsc"
              value={f.ifsc}
              onChange={(e) => branch(e.target.value)}
              maxLength={11}
              autoCapitalize="characters"
              required
            />
            {known !== null && (
              <small>
                {t(
                  known
                    ? "Bank and branch from the IFSC master"
                    : "Not in the IFSC master. Type the bank and the branch.",
                )}
              </small>
            )}
          </label>
          <label>
            {t("Bank")}
            <input
              value={f.bank}
              onChange={set("bank")}
              readOnly={known === true}
              maxLength={100}
              required
            />
          </label>
          <label>
            {t("Branch")}
            <input
              value={f.branch}
              onChange={set("branch")}
              readOnly={known === true}
              maxLength={100}
              required
            />
          </label>
          <label className="partnerTick">
            <input
              type="checkbox"
              checked={f.primary}
              onChange={(e) => put({ ...f, primary: e.target.checked })}
            />
            {t("Pay into this account")}
          </label>
        </div>
        <PickPaper
          label="Cancelled cheque or bank letter"
          has={!!held?.proof}
          picked={picked.proof}
          pick={(proof) => pick({ proof })}
          projectId={d.partner.project}
          {...{ actor, t }}
        />
        <p className="partnerNote">
          {t(
            "The Accounts Manager and the Finance Head approve it. Payments start {n} days after the approval.",
            { n: d.coolingDays },
          )}
        </p>
        <Reason value={change?.reason} t={t} />
        <Failed t={t} words={error} />
        <Buttons {...{ close, busy, t }} label="Send for approval" />
      </form>
    </Overlay>
  );
}
// Another main account, or an account that is not used any more.
export function AccountForm({ d, row, action, t, close, done }) {
  const { busy, error, send } = useSend(done);
  return (
    <Overlay
      title={
        t(action === "STOP" ? "Stop this account" : "Pay into this account") +
        " · " +
        row.last4
      }
      close={close}
      t={t}
    >
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const reason = String(
            new FormData(e.currentTarget).get("reason"),
          ).trim();
          send((key) =>
            api("mdm/partners/" + d.partner.code + "/banks", {
              method: "POST",
              key,
              body: {
                projectId: d.partner.project,
                reason,
                bank: { action, bankId: row.id },
              },
            }),
          );
        }}
      >
        <p className="partnerNote">
          {row.holder} · {row.bank} · •••• {row.last4}
        </p>
        <Reason t={t} />
        <Failed t={t} words={error} />
        <Buttons {...{ close, busy, t }} label="Send for approval" />
      </form>
    </Overlay>
  );
}
// Finance writes the name that the bank has. The program compares the names.
export function CheckForm({ path, holder, t, done }) {
  const [name, set] = useState(""),
    { busy, error, send } = useSend((answer) => {
      set("");
      done(answer);
    }),
    run = (body) => send((key) => api(path, { method: "POST", body, key }));
  return (
    <form
      className="partnerCheck"
      onSubmit={(e) => {
        e.preventDefault();
        run({ name });
      }}
    >
      <label>
        {t("Name that the bank has")}
        <input
          value={name}
          onChange={(e) => set(e.target.value)}
          maxLength={200}
          required
        />
        <small>
          {t("As on the cheque or in the answer of the bank. Given: {name}", {
            name: holder,
          })}
        </small>
      </label>
      <Failed t={t} words={error} />
      <div className="noteActs">
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ failed: true })}
        >
          {t("Check failed")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Compare the names")}
        </button>
      </div>
    </form>
  );
}
export function LinkForm({ d, t, close, done }) {
  const { busy, error, send } = useSend(done);
  return (
    <Overlay title={t("Same group as another partner")} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send((key) =>
            api("mdm/partners/" + d.partner.code + "/group", {
              method: "POST",
              key,
              body: {
                partner: String(f.get("partner")).trim().toUpperCase(),
                reason: String(f.get("reason")).trim(),
              },
            }),
          );
        }}
      >
        <p className="partnerNote">
          {t(
            "Partners of one group may have the same PAN, GSTIN or bank account.",
          )}
        </p>
        <label>
          {t("Code of the other partner")}
          <input
            name="partner"
            required
            maxLength={31}
            autoCapitalize="characters"
          />
        </label>
        <Reason t={t} label="Reason" />
        <Failed t={t} words={error} />
        <Buttons {...{ close, busy, t }} label="Link the partners" />
      </form>
    </Overlay>
  );
}
