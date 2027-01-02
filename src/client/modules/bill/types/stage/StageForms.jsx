// The small forms of the stage master: a line with its WBS code and evidence, a line of our
// own, and the sending of a change or of a template.
import { useState } from "react";
import { evidenceKinds, proRataUnits } from "../../../../../shared/billStages";
import { EntryForm, FilePick } from "../../../qa/testParts";
import { money } from "../../bookParts";
import { uploadPaper } from "../../raParts";
import { bpOf } from "./draft";
const Proof = ({ x, wbs, t }) => (
  <>
    <label>
      {t("WBS code of the stage")}
      <select name="wbs" defaultValue={x?.wbs?.[0] ?? ""}>
        <option value="">—</option>
        {wbs.map((w) => (
          <option key={w.code} value={w.code}>
            {w.code} · {w.name}
          </option>
        ))}
      </select>
    </label>
    <fieldset className="stageKinds">
      <legend>{t("Evidence needed")}</legend>
      {Object.entries(evidenceKinds).map(([k, label]) => (
        <label key={k}>
          <input type="checkbox" name={"proof-" + k} defaultChecked={x?.evidence?.includes(k)} /> {t(label)}
        </label>
      ))}
    </fieldset>
  </>
);
const proofsIn = (v) => {
  const list = Object.keys(evidenceKinds).filter((k) => v["proof-" + k]);
  if (!list.length) throw Error("Choose what proves the stage");
  return list;
};
/** @param {any} props */
export const LineForm = ({ x, wbs, close, done, t }) => (
  <EntryForm
    title={[x.sno ?? x.code, x.name].join(" · ")}
    press="Keep this line"
    {...{ close, t }}
    // More codes of a stage stay when the first one is not touched.
    save={async (v) => ({ evidence: proofsIn(v), ...(v.wbs !== (x.wbs?.[0] ?? "") && { wbs: v.wbs ? [v.wbs] : [] }) })}
    done={done}
  >
    <Proof {...{ x, wbs, t }} />
  </EntryForm>
);
/** @param {any} props */
export function AddForm({ parent, wbs, close, done, t }) {
  const [part, pays] = useState(true);
  return (
    <EntryForm
      title={t("Add line to schedule") + " · " + [parent.sno ?? parent.code, parent.name].join(" ")}
      press="Keep this line"
      {...{ close, done, t }}
      save={async (v) => {
        const givenBp = bpOf(v.pct);
        if (!givenBp || givenBp > 10000) throw Error("Enter a percentage from 0.01 to 100");
        if (!v.wbs) throw Error("Choose the WBS code");
        return { parent: parent.code, name: v.name, sno: v.sno, givenBp, wbs: [v.wbs], evidence: proofsIn(v), proRata: part, ...(part && { proRataUnit: v.unit }) };
      }}
    >
      <label>
        {t("Activity")}
        <input name="name" required maxLength={200} />
      </label>
      <div className="sitePair">
        <label>
          {t("Breakup %")}
          <input name="pct" required inputMode="decimal" />
        </label>
        <label>
          {t("S. No.")}
          <input name="sno" maxLength={20} />
        </label>
      </div>
      <label className="stageKind">
        <input type="checkbox" checked={part} onChange={(e) => pays(e.target.checked)} /> {t("Part payment allowed")}
      </label>
      {part && (
        <label>
          {t("Unit")}
          <select name="unit">
            {proRataUnits.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      )}
      <Proof {...{ x: null, wbs, t }} />
    </EntryForm>
  );
}
/** @param {any} props */
export function AskForm({ view, actor, changes, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Change the schedule") + " · " + view.part.name}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) => {
        if (!files.length && changes.some((c) => c.add || c.givenBp !== undefined || c.active !== undefined)) throw Error("Attach the client's letter");
        return send("bill/stages/master/changes", {
          partId: view.part.id,
          version: view.last,
          changes,
          reason: v.reason,
          ...(files.length && { fileId: await uploadPaper(actor, files, view.projectId) }),
        });
      }}
    >
      <p className="siteNote">
        {changes.length} {t("lines changed")}
      </p>
      <label>
        {t("Reason")}
        <textarea name="reason" rows={2} maxLength={300} required />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={view.projectId} label="Letter of the client" many={false} />
      <p className="siteNote">{t("Needed when the client pays by it differently. Not needed for a WBS code or the evidence.")}</p>
      <p className="siteNote">{t("The Project Manager and the Project Director approve it. Then it is the next version.")}</p>
    </EntryForm>
  );
}
/** @param {any} props */
export function CopyForm({ view, template, actor, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Copy into this contract") + " · " + template.key}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) => {
        if (!files.length) throw Error("Attach the page of the tender or the client's letter");
        return send("bill/stages/master/load-template", {
          partId: view.part.id,
          key: template.key,
          reason: v.reason,
          fileId: await uploadPaper(actor, files, view.projectId),
        });
      }}
    >
      <p className="siteNote" data-makes={template.count}>
        {t("It makes")} {template.count} {t("stages that are paid")} · {view.part.name} · {money(view.part.valuePaise)}
      </p>
      <p className="siteNote">{t("It takes the place of the schedule of this part.")}</p>
      {template.points.map((p) => (
        <p key={p} className="siteWarn">
          {p}
        </p>
      ))}
      <label>
        {t("Reason")}
        <textarea name="reason" rows={2} maxLength={300} required />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={view.projectId} label="Page of the tender or letter of the client" many={false} />
      <p className="siteNote">{t("The Project Manager and the Project Director approve it. Then it is the next version.")}</p>
    </EntryForm>
  );
}
