// The steps of a permit after the request: each is one short form, decided online.
import { useState } from "react";
import { gasLimits, severities } from "../../../shared/hse";
import { isoOf, localNow } from "../qa/contractParts";
import { EntryForm, FilePick, uploadAll } from "../qa/testParts";
import { milliOf, place } from "./checkParts";
import { OfflineNote, useOnline } from "./permitParts";
// The place of the phone, asked for only when the step needs it.
const placed = async () => {
  const here = await place();
  return here ? { place: here } : {};
};
/** @param {any} v */
export const gasOf = (v) => Object.fromEntries(Object.keys(gasLimits).map((k) => [k, milliOf(v["gas_" + k])]));
export const GasFields = ({ t }) => (
  <fieldset className="contractPick">
    <legend>{t("Gas test")}</legend>
    <div className="sitePair permitGas">
      {Object.entries(gasLimits).map(([k, l]) => (
        <label key={k}>
          {l.name}, {l.unit}
          <input name={"gas_" + k} required inputMode="decimal" pattern="\d{1,6}(\.\d{1,3})?" placeholder={l.least ? `${l.least / 1000} – ${l.most / 1000}` : `≤ ${l.most / 1000}`} />
        </label>
      ))}
    </div>
  </fieldset>
);
const Words = ({ label = "Reason", least = 0, needed = true, name = "reason", t }) => (
  <label>
    {t(label)}
    <textarea name={name} rows={3} required={needed} minLength={needed ? least || undefined : undefined} maxLength={500} />
  </label>
);
// Refused with the reason; what was not in place can go out as an observation too.
export function RefuseForm({ actor, d, words = "", files: given = [], ...props }) {
  const { t } = props,
    [files, add] = useState(given),
    [raise, want] = useState(false);
  return (
    <EntryForm
      {...props}
      title={`${t("Refuse")} · ${d.reference}`}
      press="Refuse"
      save={async (v, send) =>
        send(`hse/permits/${d.id}/refuse`, {
          reason: v.reason,
          ...(raise && { observation: { severity: v.severity, photoIds: await uploadAll(actor, files), ...(await placed()) } }),
        })
      }
    >
      <label>
        {t("Reason")}
        <textarea name="reason" rows={3} required minLength={10} maxLength={500} defaultValue={words} />
      </label>
      <label className="qaCheck">
        <input type="checkbox" checked={raise} onChange={(e) => want(e.target.checked)} />
        {t("Raise a safety observation with it")}
      </label>
      {raise && (
        <>
          <label>
            {t("Severity")}
            <select name="severity" defaultValue="HIGH">
              {Object.entries(severities).map(([k, x]) => (
                <option key={k} value={k}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          <FilePick {...{ actor, files, t }} projectId={d.projectId} change={add} label="Photos at the place" />
        </>
      )}
    </EntryForm>
  );
}
function Authorise({ d, ...props }) {
  const { t } = props;
  return (
    <EntryForm {...props} title={`${t("Authorise")} · ${d.reference}`} press="Authorise" save={(v, send) => send(`hse/permits/${d.id}/authorise`, { version: d.version, comment: v.remark || undefined })}>
      <p>
        <b>{d.title}</b> · {d.location}
      </p>
      <Words label="Remark" name="remark" needed={false} t={t} />
    </EntryForm>
  );
}
const GasTest = ({ d, ...props }) => (
  <EntryForm {...props} title={`${props.t("Enter gas test")} · ${d.reference}`} save={(v, send) => send(`hse/permits/${d.id}/gas-test`, gasOf(v))}>
    <GasFields t={props.t} />
  </EntryForm>
);
const Suspend = ({ d, ...props }) => (
  <EntryForm {...props} title={`${props.t("Suspend")} · ${d.reference}`} press="Suspend" save={(v, send) => send(`hse/permits/${d.id}/suspend`, { reason: v.reason })}>
    <p>{props.t("The work stops at once")}</p>
    <Words t={props.t} />
  </EntryForm>
);
// Fresh checks at the place: photos, and a new gas test where the type asks for one.
function Resume({ actor, d, ...props }) {
  const { t } = props,
    [files, add] = useState([]);
  return (
    <EntryForm
      {...props}
      title={`${t("Resume")} · ${d.reference}`}
      press="Resume"
      save={async (v, send) =>
        send(`hse/permits/${d.id}/resume`, { photoIds: await uploadAll(actor, files), ...(d.gasTest && { gasTest: gasOf(v) }), ...(await placed()) })
      }
    >
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={add} label="Photos at the place" />
      {d.gasTest && <GasFields t={t} />}
    </EntryForm>
  );
}
const Extend = ({ d, ...props }) => (
  <EntryForm {...props} title={`${props.t("Ask for more time")} · ${d.reference}`} press="Send" save={(v, send) => send(`hse/permits/${d.id}/extend`, { to: isoOf(v.to), reason: v.reason })}>
    <label>
      {props.t("New end")}
      <input name="to" type="datetime-local" required min={localNow(d.to)} defaultValue={localNow(Date.parse(d.to) + 3600000)} />
    </label>
    <Words t={props.t} />
  </EntryForm>
);
function DecideTime({ d, ...props }) {
  const { t } = props,
    [yes, say] = useState(true);
  return (
    <EntryForm
      {...props}
      title={`${t("Decide on more time")} · ${d.reference}`}
      press={yes ? "Approve" : "Refuse"}
      save={(v, send) => send(`hse/permits/${d.id}/extend/decide`, { action: yes ? "approve" : "return", comment: v.reason || undefined })}
    >
      <p>
        <b>
          {t("New end")}: {localNow(d.moreTime.to).slice(11)}
        </b>{" "}
        · {d.moreTime.reason}
      </p>
      <label>
        {t("Decision")}
        <select value={yes ? "yes" : "no"} onChange={(e) => say(e.target.value === "yes")}>
          <option value="yes">{t("Approve")}</option>
          <option value="no">{t("Refuse")}</option>
        </select>
      </label>
      <Words key={String(yes)} label={yes ? "Remark" : "Reason"} needed={!yes} least={10} t={t} />
    </EntryForm>
  );
}
function HandBack({ actor, d, ...props }) {
  const { t } = props,
    [files, add] = useState([]);
  return (
    <EntryForm
      {...props}
      title={`${t("Hand back")} · ${d.reference}`}
      press="Hand back"
      save={async (v, send) =>
        send(`hse/permits/${d.id}/hand-back`, {
          safe: v.safe === "on",
          crewOut: v.crewOut === "on",
          ...(d.isolations.length > 0 && { isolationsRemoved: v.isolations === "on" }),
          note: v.note || undefined,
          photoIds: await uploadAll(actor, files),
        })
      }
    >
      {[
        ["safe", "The place is safe"],
        ["crewOut", "The workers are out"],
        ...(d.isolations.length ? [["isolations", "The isolations are removed"]] : []),
      ].map(([k, words]) => (
        <label key={k} className="qaCheck">
          <input type="checkbox" name={k} required />
          {t(words)}
        </label>
      ))}
      <Words label="Is the work done or stopped?" name="note" needed={false} t={t} />
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={add} label="Photos at the place" />
    </EntryForm>
  );
}
function Close({ actor, d, ...props }) {
  const { t } = props,
    [files, add] = useState([]);
  return (
    <EntryForm
      {...props}
      title={`${t("Close permit")} · ${d.reference}`}
      press="Close permit"
      save={async (_, send) => send(`hse/permits/${d.id}/close`, { photoIds: await uploadAll(actor, files), ...(await placed()) })}
    >
      <p>{t("You looked at the place: it is safe, clean and empty")}</p>
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={add} label="Photos at the place" />
    </EntryForm>
  );
}
// The refused permit once more, with new times. Every check runs anew.
function Again({ d, ...props }) {
  const { t } = props,
    length = Date.parse(d.to) - Date.parse(d.from),
    from = Date.parse(d.now) + 7200000 + 300000;
  return (
    <EntryForm
      {...props}
      title={`${t("Ask again")} · ${d.reference}`}
      press="Send for issue"
      save={(v, send) => send(`hse/permits/${d.id}/submit`, { from: isoOf(v.from), to: isoOf(v.to), urgentReason: v.urgent || undefined })}
    >
      <p>
        <b>{t("Refused")}</b> · {d.refusedReason}
      </p>
      <div className="sitePair">
        <label>
          {t("From")}
          <input name="from" type="datetime-local" required defaultValue={localNow(from)} />
        </label>
        <label>
          {t("To")}
          <input name="to" type="datetime-local" required defaultValue={localNow(from + length)} />
        </label>
      </div>
      <label>
        {t("Why it is urgent")}
        <input name="urgent" minLength={5} maxLength={300} />
      </label>
    </EntryForm>
  );
}
const forms = { authorise: Authorise, decideTime: DecideTime, close: Close, resume: Resume, handBack: HandBack, again: Again, refuse: RefuseForm, gasTest: GasTest, extend: Extend, suspend: Suspend };
/** @param {any} props */
export function PermitForm({ what, ...props }) {
  const Form = forms[what],
    online = useOnline();
  return online ? (
    <Form {...props} />
  ) : (
    <EntryForm {...props} title={props.d.reference} press="Try again" save={() => Promise.reject(Error("No signal. A permit is decided online only."))}>
      <OfflineNote t={props.t} />
    </EntryForm>
  );
}
