// The forms of an NCR: what is done about it, its cost line by line, the repair, the
// check of the repair, the decision, and the actions. Every decision is taken online.
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { actionKinds, costKinds, costOwners, dispositions } from "../../../shared/qa";
import { useServerData } from "../../platform/shell/useNavigation";
import { ncrsApi } from "./ncrParts";
import { Options } from "./ncrRaise";
import { moment, shortDay } from "./rfiParts";
import { Reason } from "./testForms";
import { EntryForm, FilePick, milli, uploadAll } from "./testParts";
const path = (d) => ncrsApi + "/" + d.id;
const Head = ({ d }) => (
  <p>
    <b>{d.reference}</b> · {d.defect}
    <small>{d.location}</small>
  </p>
);
// ---------- what is done ----------
export function PlanForm({ d, ...props }) {
  const { t } = props,
    [what, choose] = useState(d.disposition ?? ""),
    asItIs = what === "USE_AS_IS",
    firm = ["SUBCONTRACTOR", "WORK_ORDER"].includes(d.responsibleType);
  return (
    <EntryForm
      {...props}
      title={t("Decision")}
      press={asItIs ? "Ask for the concession" : "Save"}
      save={(v, send) =>
        send(path(d) + "/repair", {
          version: d.version,
          disposition: what,
          costOwner: v.costOwner,
          ...(v.costCode && { costCode: v.costCode }),
          ...(asItIs
            ? { reason: v.reason, structural: v.structural === "on", reducedRatePaise: v.rate ? Math.round(Number(v.rate) * 100) : undefined }
            : { plan: v.plan, planBy: v.planBy, dueOn: v.dueOn }),
        })
      }
    >
      <Head d={d} />
      <label>
        {t("What is done")}
        <select required value={what} onChange={(e) => choose(e.target.value)}>
          <option value="">{t("Choose")}</option>
          <Options of={dispositions} t={t} />
        </select>
      </label>
      {asItIs ? (
        <>
          <p className="siteNote">{t("The Project Manager agrees before the work stays as it is.")}</p>
          <Reason t={t} />
          {firm && (
            <label>
              {t("Lower rate in ₹, if one is agreed")}
              <input name="rate" type="number" min="0.01" step="0.01" inputMode="decimal" />
            </label>
          )}
          <label className="ncrTick">
            <input name="structural" type="checkbox" />
            {t("A structural element: the client's consultant signs too")}
          </label>
        </>
      ) : (
        <>
          <label>
            {t("Plan of the repair")}
            <textarea name="plan" rows={3} maxLength={1000} defaultValue={d.plan ?? ""} />
          </label>
          <label>
            {t("Who does it")}
            <input name="planBy" maxLength={120} defaultValue={d.planBy ?? d.whose ?? ""} />
          </label>
          <label>
            {t("Ready by")}
            <input name="dueOn" type="date" defaultValue={d.planDueOn ?? ""} />
          </label>
        </>
      )}
      <label>
        {t("Who pays")}
        <select name="costOwner" required defaultValue={d.costOwner ?? ""}>
          <Options
            of={Object.fromEntries(Object.entries(costOwners).filter(([k]) => k !== "SUBCONTRACTOR" || firm))}
            t={t}
          />
        </select>
      </label>
      <label>
        {t("Cost code of our own cost")}
        <select name="costCode" defaultValue={d.costCode ?? ""}>
          <option value="">{t("None")}</option>
          {d.costCodes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </select>
      </label>
    </EntryForm>
  );
}
// ---------- the cost ----------
const keyOf = (x) => [x.trade, x.skill, x.contractor].map((v) => v ?? "").join("|"),
  idOf = (l) => l.itemId ?? l.machineId ?? l.testRequestId ?? keyOf(l),
  bare = (kind = "LABOUR") => ({ key: crypto.randomUUID(), kind, what: "", much: "" });
export function CostForm({ d, ...props }) {
  const { t } = props,
    { data, error } = useServerData(true, path(d) + "/cost-choices", "", undefined, ""),
    [lines, set] = useState(() =>
      d.cost.lines.length
        ? d.cost.lines.map((l) => ({ key: l.id, kind: l.kind, what: idOf(l), name: l.label, much: String(l.quantityMilli / 1000) }))
        : [bare()],
    ),
    change = (key, more) => set((list) => list.map((l) => (l.key === key ? { ...l, ...more } : l))),
    choices = {
      LABOUR: (data?.trades ?? []).map((x) => [keyOf(x), [x.trade, x.skill, x.contractor].filter(Boolean).join(" · ")]),
      MATERIAL: (data?.items ?? []).map((x) => [x.id, x.name + " · " + x.code]),
      MACHINE: (data?.machines ?? []).map((x) => [x.id, [x.name, x.tag].filter(Boolean).join(" · ")]),
      TEST: (data?.tests ?? []).map((x) => [x.id, x.reference + " · " + x.title]),
    },
    of = (kind) => lines.filter((l) => l.kind === kind && l.what);
  return (
    <EntryForm
      {...props}
      wide
      title={t("Cost of the repair")}
      save={(_v, send) =>
        send(
          path(d) + "/cost",
          {
            version: d.version,
            labour: of("LABOUR").map((l) => {
              const [trade, skill, contractor] = l.what.split("|");
              return { trade, skill: skill || undefined, contractor: contractor || undefined, daysMilli: milli(l.much) };
            }),
            material: of("MATERIAL").map((l) => ({ itemId: l.what, quantityMilli: milli(l.much) })),
            machine: of("MACHINE").map((l) => ({ machineId: l.what, daysMilli: milli(l.much) })),
            test: of("TEST").map((l) => ({ testRequestId: l.what })),
          },
          { method: "PUT" },
        )
      }
    >
      <p className="siteNote">
        {t("Enter who, what and how much. The rate comes from the approved rates of the project.")}
      </p>
      {error && <p role="alert">{t(error.message)}</p>}
      {lines.map((l, i) => {
        const list = choices[l.kind],
          known = !l.what || list.some(([id]) => id === l.what);
        return (
          <fieldset className="ncrLine" key={l.key} data-line={i + 1}>
            <label className="ncrKind">
              {t("Kind")}
              <select value={l.kind} onChange={(e) => change(l.key, { kind: e.target.value, what: "" })}>
                <Options of={costKinds} t={t} />
              </select>
            </label>
            <label className="ncrWho">
              {t("Who or what")}
              <select required value={l.what} onChange={(e) => change(l.key, { what: e.target.value })}>
                <option value="">{t("Choose")}</option>
                {!known && <option value={l.what}>{l.name}</option>}
                {list.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {l.kind !== "TEST" && (
              <label className="ncrMuch">
                {t(l.kind === "LABOUR" ? "Man-days" : l.kind === "MACHINE" ? "Days" : "Quantity")}
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  inputMode="decimal"
                  required
                  value={l.much}
                  onChange={(e) => change(l.key, { much: e.target.value })}
                />
              </label>
            )}
            <button type="button" aria-label={t("Remove line") + " " + (i + 1)} onClick={() => set((x) => x.filter((y) => y.key !== l.key))}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </fieldset>
        );
      })}
      {!lines.length && <p className="siteNote">{t("No cost for us")}</p>}
      <button type="button" className="siteView" data-add="" onClick={() => set((x) => [...x, bare(x.at(-1)?.kind)])}>
        <Plus size={16} aria-hidden="true" />
        {t("Add a line")}
      </button>
    </EntryForm>
  );
}
// ---------- the repair and its check ----------
export function RectifyForm({ d, actor, ...props }) {
  const [files, setFiles] = useState([]),
    { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Rectified")}
      press="Rectified"
      save={async (v, send) => {
        if (!files.length) throw Error("Add a photo of the repaired work");
        return send(path(d) + "/rectify", { version: d.version, words: v.words, photoIds: await uploadAll(actor, files) });
      }}
    >
      <Head d={d} />
      <label>
        {t("What was done")}
        <textarea name="words" rows={3} required maxLength={1000} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} label="Photos of the repaired work" />
    </EntryForm>
  );
}
export function VerifyForm({ d, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Verify")}
      press="Verify and send"
      save={(v, send) => {
        if (!d.rechecks.length) throw Error("Choose the approved request that checked the repair");
        return send(path(d) + "/submit", { reinspectionId: v.request });
      }}
    >
      <Head d={d} />
      {d.rechecks.length ? (
        <label>
          {t("Request that checked the repair")}
          <select name="request" required defaultValue={d.recheck?.id ?? d.rechecks[0].id}>
            {d.rechecks.map((r) => (
              <option key={r.id} value={r.id}>
                {r.reference} · {r.title} · {moment(r.finalizedAt)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="siteWarn" role="note">
          {t("No approved request after the repair yet. Raise an RFI for this work and inspect it.")}
        </p>
      )}
      {d.openActions > 0 && (
        <p className="siteWarn" role="note">
          {t("A corrective action is still open")}
        </p>
      )}
      <p className="siteNote">{t(d.needsManager ? "Next: Quality Manager, then Project Manager" : "Next: Quality Manager")}</p>
    </EntryForm>
  );
}
export function ApproveForm({ d, ...props }) {
  const { t } = props,
    concession = d.status === "CONCESSION_REVIEW",
    word = concession ? "Agree" : d.lastStep ? "Close NCR" : "Agree and send on";
  return (
    <EntryForm
      {...props}
      title={t(concession ? "Concession" : "Closure")}
      press={word}
      save={(v, send) => send(path(d) + "/decide", { action: "approve", ...(v.comment && { comment: v.comment }) })}
    >
      <Head d={d} />
      {concession && <p>{d.concession.reason}</p>}
      {d.held.length > 0 && <p className="siteNote">{t("The held bill lines come free with the last decision.")}</p>}
      <label>
        {t("Remark")}
        <textarea name="comment" rows={2} maxLength={500} />
      </label>
    </EntryForm>
  );
}
export function ReturnForm({ d, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Send back")}
      press="Send back"
      save={(v, send) => send(path(d) + "/decide", { action: "return", comment: v.reason })}
    >
      <Head d={d} />
      <Reason t={t} />
    </EntryForm>
  );
}
// ---------- the actions ----------
export function ActionForm({ d, ...props }) {
  const { t } = props,
    people = useServerData(true, path(d) + "/people", "", undefined, "").data ?? [];
  return (
    <EntryForm
      {...props}
      title={t("Add an action")}
      save={(v, send) => send(path(d) + "/actions", { kind: v.kind, action: v.action, ownerId: v.owner, dueOn: v.dueOn })}
    >
      <label>
        {t("Kind")}
        <select name="kind">
          <Options of={actionKinds} t={t} />
        </select>
      </label>
      <label>
        {t("What is done")}
        <textarea name="action" rows={3} required maxLength={500} />
      </label>
      <label>
        {t("Who does it")}
        <select name="owner" required defaultValue="">
          <option value="">{t("Choose")}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Ready by")}
        <input name="dueOn" type="date" required />
      </label>
    </EntryForm>
  );
}
export function EndAction({ d, action: a, actor, ...props }) {
  const [files, setFiles] = useState([]),
    { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Done")}
      press="Done"
      save={async (v, send) =>
        send("qa/ncr-actions/" + a.id + "/done", { version: a.version, evidence: v.evidence, photoIds: await uploadAll(actor, files) })
      }
    >
      <p>
        <b>{a.action}</b>
        <small>{[t(a.kindWord), shortDay(a.dueOn)].join(" · ")}</small>
      </p>
      <label>
        {t("What was done")}
        <textarea name="evidence" rows={3} required maxLength={1000} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} label="Photos" />
    </EntryForm>
  );
}
