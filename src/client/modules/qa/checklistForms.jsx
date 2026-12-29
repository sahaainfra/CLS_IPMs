// The forms of a change: switch a line, lock it, add one, and decide about it.
import { useState } from "react";
import { lineKinds } from "../../../shared/qaChecklists";
import { frequencies, testPlaces } from "../../../shared/qaTests";
import { EntryForm, milli, whole } from "./testParts";
import { Reason } from "./testForms";
import { lineText } from "./words";
const Tick = ({ name, label, t }) => (
  <label className="qaCheck">
    <input type="checkbox" name={name} />
    {t(label)}
  </label>
);
// Where the change counts: the whole project, or one part of its work.
const Place = ({ d, element, t, disabled = false }) =>
  d.elements.length > 0 && (
    <label>
      {t("Part of the work")}
      <select name="element" defaultValue={element} disabled={disabled}>
        <option value="">{t("The whole project")}</option>
        {d.elements.map((e) => (
          <option key={e.code} value={e.code}>
            {e.code} · {e.name}
          </option>
        ))}
      </select>
    </label>
  );
const Way = ({ d, t }) => (
  <p className="siteNote">
    {t(
      d.can.approve
        ? "It counts at once for everything that is raised from now on."
        : "The Quality Manager approves it first. What is raised already stays as it is.",
    )}
  </p>
);
export function SwitchForm({ d, l, element, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(l.on ? "Switch off" : "Switch on")}
      press={d.can.approve ? "Save" : "Send for approval"}
      save={(v, send) =>
        send(
          `qa/checklists/${d.id}/lines/${l.key}/setting`,
          { projectId: d.projectId, on: !l.on, element: v.element || null, reason: v.reason },
          { method: "PUT" },
        )
      }
    >
      <p>
        <b>{lineText(l, t)}</b>
      </p>
      <Place {...{ d, element, t }} />
      <Reason t={t} />
      <Way d={d} t={t} />
    </EntryForm>
  );
}
export function LockForm({ d, l, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(l.locked ? "Unlock" : "Lock")}
      press={l.locked ? "Unlock" : "Lock"}
      save={(v, send) =>
        send(
          `qa/checklists/${d.id}/lines/${l.key}/setting`,
          { projectId: d.projectId, locked: !l.locked, reason: v.reason },
          { method: "PUT" },
        )
      }
    >
      <p>
        <b>{lineText(l, t)}</b>
      </p>
      <p className="siteNote">{t("A locked line can never be switched off.")}</p>
      <Reason t={t} />
    </EntryForm>
  );
}
const Limits = ({ t, needed }) => (
  <div className="qaThree">
    <label>
      {t("Unit")}
      <input name="unit" maxLength={20} required={needed} />
    </label>
    <label>
      {t("At least")}
      <input name="least" type="number" step="0.001" inputMode="decimal" />
    </label>
    <label>
      {t("At most")}
      <input name="most" type="number" step="0.001" inputMode="decimal" />
    </label>
  </div>
);
// What is entered on a line, and what it asks for.
const Kind = ({ kind, setKind, t }) => (
  <>
    <label>
      {t("What is entered")}
      <select value={kind} onChange={(e) => setKind(e.target.value)}>
        {Object.entries(lineKinds).map(([k, label]) => (
          <option key={k} value={k}>
            {t(label)}
          </option>
        ))}
      </select>
    </label>
    {kind === "VALUE" && <Limits t={t} needed />}
    <Tick name="photo" label="Photo needed" t={t} />
    <Tick name="hold" label="Hold line: Not OK stops the approval" t={t} />
  </>
);
function TestFields({ unit, t }) {
  return (
    <>
      <label>
        {t("How often")}
        <select name="frequency">
          {Object.entries(frequencies).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <div className="sitePair">
        <label>
          {t("One for each")} {unit ?? ""}
          <input name="everyMilli" type="number" min="0" step="0.001" inputMode="decimal" />
        </label>
        <label>
          {t("Or after days")}
          <input name="everyDays" type="number" min="0" max="366" inputMode="numeric" />
        </label>
      </div>
      <div className="sitePair">
        <label>
          {t("Where")}
          <select name="place">
            {Object.entries(testPlaces).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Result due after days")}
          <input name="dueDays" type="number" min="0" max="180" required inputMode="numeric" defaultValue={1} />
        </label>
      </div>
      <Limits t={t} needed={false} />
    </>
  );
}
export function AddLineForm({ d, element, ...props }) {
  const { t } = props,
    [kind, setKind] = useState("OK"),
    [company, wide] = useState(false),
    test = d.kind === "TEST";
  return (
    <EntryForm
      {...props}
      title={t(test ? "Add a test" : "Add a line")}
      press={d.can.approve && !company ? "Save" : "Send for approval"}
      save={(v, send) =>
        send(`qa/checklists/${d.id}/lines`, {
          projectId: d.projectId,
          text: v.text,
          te: v.te || null,
          company,
          element: company ? null : v.element || null,
          reason: v.reason,
          ...(test
            ? {
                standard: v.standard || null,
                frequency: v.frequency,
                everyMilli: milli(v.everyMilli) || null,
                everyDays: whole(v.everyDays) || null,
                place: v.place,
                dueDays: whole(v.dueDays),
              }
            : { kind, photo: v.photo === "on", hold: v.hold === "on", locked: v.locked === "on" }),
          ...((kind === "VALUE" || (test && v.unit)) && {
            unit: v.unit,
            least: milli(v.least),
            most: milli(v.most),
          }),
        })
      }
    >
      <p>
        <b>{t(d.title)}</b>
        {d.itp && ` · ${d.itp} · ${t("Step")} ${d.stepNo}`}
      </p>
      <label>
        {t(test ? "Test" : "Line")}
        <input name="text" required maxLength={test ? 80 : 200} />
      </label>
      <label>
        {t("In Telugu, if you have it")}
        <input name="te" maxLength={200} lang="te" />
      </label>
      {test ? (
        <>
          <label>
            {t("Standard or method, if there is one")}
            <input name="standard" maxLength={120} />
          </label>
          <TestFields unit={d.unit} t={t} />
        </>
      ) : (
        <>
          <Kind {...{ kind, setKind, t }} />
          {d.can.approve && <Tick name="locked" label="Locked: it can never be switched off" t={t} />}
        </>
      )}
      <Place key={String(company)} {...{ d, t }} element={company ? "" : element} disabled={company} />
      <label className="qaCheck">
        <input type="checkbox" checked={company} onChange={(e) => wide(e.target.checked)} />
        {t("Company standard, for every project")}
      </label>
      <Reason t={t} />
      {company ? (
        <p className="siteNote">{t("The Project Director approves it after the Quality Manager.")}</p>
      ) : (
        <Way d={d} t={t} />
      )}
    </EntryForm>
  );
}
// One more line on the inspection that is open. It stands on this request only, and
// the Quality Manager sees it as a proposal for the list.
export function ExtraLineForm({ inspection, ...props }) {
  const { t } = props,
    [kind, setKind] = useState("OK");
  return (
    <EntryForm
      {...props}
      title={t("Add a line")}
      press="Save"
      save={(v, send) =>
        send(`qa/inspections/${inspection.id}/lines`, {
          version: inspection.version,
          text: v.text,
          kind,
          photo: v.photo === "on",
          hold: v.hold === "on",
          reason: v.reason,
          ...(kind === "VALUE" && { unit: v.unit, least: milli(v.least), most: milli(v.most) }),
        })
      }
    >
      <label>
        {t("Line")}
        <input name="text" required maxLength={200} />
      </label>
      <Kind {...{ kind, setKind, t }} />
      <Reason t={t} />
      <p className="siteNote">{t("Extra line of this inspection")}</p>
    </EntryForm>
  );
}
const presses = { approve: "Approve", return: "Send back", drop: "Drop" };
export function DecisionForm({ x, way, place, ...props }) {
  const { t } = props,
    proposed = x.state === "PROPOSED",
    press = proposed ? { approve: "Add to the list", return: "Not needed" }[way] : presses[way];
  return (
    <EntryForm
      {...props}
      title={t(press)}
      press={press}
      save={(v, send) =>
        way === "drop"
          ? send(`qa/checklist-changes/${x.id}/drop`, {})
          : send(`qa/checklist-changes/${x.id}/decide`, {
              action: way,
              version: x.version,
              ...(v.comment && { comment: v.comment }),
            })
      }
    >
      <p>
        <b>{lineText({ text: x.text, te: x.line?.te }, t)}</b>
      </p>
      <p className="siteNote">{place}</p>
      <p className="siteNote">
        {x.by} · {x.reason}
      </p>
      {way === "approve" && (
        <p className="siteNote">{t("It counts at once for everything that is raised from now on.")}</p>
      )}
      {way === "return" && (
        <label>
          {t("Reason")}
          <textarea name="comment" rows={3} minLength={5} maxLength={500} required />
        </label>
      )}
    </EntryForm>
  );
}
export function SendAgainForm({ x, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Send again")}
      press="Send for approval"
      save={(v, send) => send(`qa/checklist-changes/${x.id}/send`, { reason: v.reason })}
    >
      <p>
        <b>{lineText({ text: x.text, te: x.line?.te }, t)}</b>
      </p>
      {x.sentBack && <p className="siteWarn">{x.sentBack}</p>}
      <label>
        {t("Reason")}
        <textarea name="reason" rows={3} minLength={10} maxLength={500} required defaultValue={x.reason} />
      </label>
    </EntryForm>
  );
}
