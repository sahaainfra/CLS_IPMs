// The forms of the steps of a test and of a lot.
import { useState } from "react";
import { failureTypes } from "../../../shared/qaTests";
import { ScanField } from "./cubeScan";
import {
  EntryForm,
  FilePick,
  milli,
  planWord,
  strength,
  uploadAll,
  whole,
} from "./testParts";
const DayField = ({ name, label, today, t, min = undefined }) => (
  <label>
    {t(label)}
    <input name={name} type="date" required max={today} min={min} defaultValue={today} />
  </label>
);
export const Reason = ({ t, label = "Reason", needed = true, least = 10 }) => (
  <label>
    {t(label)}
    <textarea name="reason" rows={3} minLength={needed ? least : undefined} maxLength={500} required={needed} />
  </label>
);
const Machine = ({ machines, kind, t }) => {
  const list = machines.filter((m) => !kind || m.kind === kind);
  if (!list.length) return null;
  return (
    <label>
      {t("Machine")}
      <select name="equipmentId" required={!!kind} defaultValue={list.length === 1 && kind ? list[0].id : ""}>
        <option value="">{t(kind ? "Choose" : "None")}</option>
        {list.map((m) => (
          <option key={m.id} value={m.id}>
            {m.reference} · {t(m.word)}
          </option>
        ))}
      </select>
    </label>
  );
};
export function SampleForm({ d, x, ...props }) {
  const [files, setFiles] = useState([]),
    { t, actor } = props;
  return (
    <EntryForm
      {...props}
      title={t("Take sample")}
      save={async (v, send) => {
        if (!files.length) throw Error("Add a photo of the sample");
        return send(`qa/tests/material/${x.recordId}/sample`, {
          version: x.version,
          sampledOn: v.day,
          photoIds: await uploadAll(actor, files),
        });
      }}
    >
      <p>
        <b>{x.reference}</b> · {planWord(x.title, t)}
      </p>
      <DayField name="day" label="Sample taken on" today={d.today} min={d.lot?.receivedOn} t={t} />
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} label="Photo of the sample" />
    </EntryForm>
  );
}
// The sets of a pour go to the laboratory together, each with its own entry.
export function SendForm({ d, tests, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Send to laboratory")}
      press="Send"
      save={async (v, send) => {
        let last;
        for (const x of tests)
          last = await send(`qa/tests/${d.kind}/${x.recordId}/send`, {
            version: x.version,
            laboratoryId: v.laboratoryId,
            sentOn: v.day,
            labReference: v.labReference || null,
          });
        return last;
      }}
    >
      <p>
        <b>{tests.map((x) => x.reference).join(", ")}</b>
      </p>
      <label>
        {t("Laboratory")}
        <select name="laboratoryId" required defaultValue="">
          <option value="">{t("Choose")}</option>
          {d.laboratories.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <DayField name="day" label="Sent on" today={d.today} t={t} />
      <label>
        {t("Test request number")}
        <input name="labReference" maxLength={60} />
      </label>
    </EntryForm>
  );
}
const cubeFields = [
  ["lengthMm", "Length, mm"],
  ["widthMm", "Width, mm"],
  ["heightMm", "Height, mm"],
  ["weight", "Weight, kg"],
  ["load", "Maximum load, kN"],
];
export function CubeForm({ d, tests, scan = null, ...props }) {
  const { t, actor } = props,
    [id, choose] = useState(scan?.testId ?? tests[0].recordId),
    // The label of each cube, in the order of the cubes.
    [labels, keep] = useState(() => (scan ? [1, 2, 3].map((n) => (n === scan.cubeNo ? scan.code : null)) : [null, null, null])),
    x = tests.find((s) => s.recordId === id),
    [files, setFiles] = useState([]),
    [cubes, setCubes] = useState([{}, {}, {}]),
    away = !!x.sentOn,
    scans = !away && x.mustScan,
    typed = (i, k, v) => setCubes(cubes.map((c, n) => (n === i ? { ...c, [k]: v } : c))),
    strengthOf = (c) =>
      c.load > 0 && c.lengthMm > 0 && c.widthMm > 0
        ? Math.round((Number(c.load) * 1e6) / (c.lengthMm * c.widthMm))
        : null;
  return (
    <EntryForm
      {...props}
      wide
      title={t("Enter results")}
      save={async (v, send) => {
        if (scans && labels.some((l) => !l)) throw Error("Scan the cube label");
        const [reportFileId] = await uploadAll(actor, files);
        return send(`qa/cubes/${x.sampleId}/results`, {
          version: x.version,
          ageDays: d.ageDays,
          ...(scans && { labels }),
          testedOn: v.day,
          equipmentId: v.equipmentId || undefined,
          remark: v.remark || null,
          reportFileId,
          ...(away
            ? { strengthsMilli: [0, 1, 2].map((i) => milli(v["strength" + i])) }
            : {
                cubes: cubes.map((c) => ({
                  lengthMm: whole(c.lengthMm),
                  widthMm: whole(c.widthMm),
                  heightMm: whole(c.heightMm),
                  weightG: milli(c.weight),
                  loadN: milli(c.load),
                  failure: c.failure,
                })),
              }),
        });
      }}
    >
      <label>
        {t("Cube set")}
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            keep([null, null, null]);
          }}
        >
          {tests.map((s) => (
            <option key={s.recordId} value={s.recordId}>
              {s.sampleNo}
            </option>
          ))}
        </select>
      </label>
      <div className="sitePair">
        <DayField name="day" label="Tested on" today={d.today} min={x.dueOn} t={t} />
        {!away && <Machine machines={d.machines} kind="COMPRESSION" t={t} />}
      </div>
      {scans && (
        <ScanField
          testId={id}
          found={(c) => keep((now) => now.map((l, i) => (i === c.cubeNo - 1 ? c.code : l)))}
          t={t}
        />
      )}
      {away ? (
        <div className="qaThree">
          {[0, 1, 2].map((i) => (
            <label key={i}>
              {`${t("Cube")} ${i + 1}, MPa`}
              <input name={"strength" + i} type="number" inputMode="decimal" step="0.001" min="0.001" max="200" required />
            </label>
          ))}
        </div>
      ) : (
        cubes.map((c, i) => (
          <fieldset key={i} className="qaCube" data-cube={i + 1} disabled={scans && !labels[i]}>
            <legend>
              {t("Cube")} {i + 1}
              {scans && ` · ${t(labels[i] ? "Scanned" : "Not scanned yet")}`}
              {strengthOf(c) !== null && <b>{` · ${strength(strengthOf(c))} MPa`}</b>}
            </legend>
            {cubeFields.map(([k, label]) => (
              <label key={k}>
                {t(label)}
                <input
                  type="number"
                  inputMode="decimal"
                  // A browser counts the steps from the smallest value, so both are the same.
                  step={["weight", "load"].includes(k) ? "0.001" : "1"}
                  min={["weight", "load"].includes(k) ? "0.001" : "1"}
                  required
                  value={c[k] ?? ""}
                  onChange={(e) => typed(i, k, e.target.value)}
                />
              </label>
            ))}
            <label>
              {t("Type of failure")}
              <select required value={c.failure ?? ""} onChange={(e) => typed(i, "failure", e.target.value)}>
                <option value="">{t("Choose")}</option>
                {Object.entries(failureTypes).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        ))
      )}
      {away && (
        <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} many={false} label="Report of the laboratory" />
      )}
      <label>
        {t("Remark, if any")}
        <input name="remark" maxLength={500} />
      </label>
    </EntryForm>
  );
}
export const limitWords = (l, t) =>
  l.least === null && l.most === null
    ? t("No limit in the plan")
    : [
        l.least !== null && t("At least") + " " + strength(l.least),
        l.most !== null && t("At most") + " " + strength(l.most),
      ]
        .filter(Boolean)
        .join(", ") +
      " " +
      l.unit;
export function MaterialForm({ d, x, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]),
    free = !x.limits.length || x.limits.some((l) => l.least === null && l.most === null);
  return (
    <EntryForm
      {...props}
      title={t("Enter results")}
      save={async (v, send) => {
        const [reportFileId] = await uploadAll(actor, files);
        return send(`qa/test-requests/${x.recordId}/results`, {
          version: x.version,
          testedOn: v.day,
          values: Object.fromEntries(x.limits.map((l) => [l.key, milli(v["v_" + l.key])])),
          ...(free && { passed: v.passed === "yes" }),
          equipmentId: v.equipmentId || undefined,
          reportFileId,
          remark: v.remark || null,
        });
      }}
    >
      <p>
        <b>{x.reference}</b> · {planWord(x.title, t)}
      </p>
      <div className="sitePair">
        <DayField name="day" label="Tested on" today={d.today} min={x.sampledOn} t={t} />
        {!x.sentOn && <Machine machines={d.machines} kind={null} t={t} />}
      </div>
      {x.limits.map((l) => (
        <label key={l.key}>
          {t(l.label)}, {l.unit}
          <input name={"v_" + l.key} type="number" inputMode="decimal" step="0.001" required />
          <small>{limitWords(l, t)}</small>
        </label>
      ))}
      {free && (
        <fieldset className="optPicks">
          <legend>{t("Result")}</legend>
          <label>
            <input type="radio" name="passed" value="yes" required /> {t("Passed")}
          </label>
          <label>
            <input type="radio" name="passed" value="no" /> {t("Failed")}
          </label>
        </fieldset>
      )}
      {x.sentOn && (
        <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} many={false} label="Report of the laboratory" />
      )}
      <label>
        {t("Remark, if any")}
        <input name="remark" maxLength={500} />
      </label>
    </EntryForm>
  );
}
// One report often covers several sets: it is linked to each of them.
export function ReportForm({ d, tests, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Upload report")}
      save={async (_v, send) => {
        if (!files.length) throw Error("Add the report");
        const [fileId] = await uploadAll(actor, files);
        let last;
        for (const x of tests)
          last = await send(`qa/tests/${d.kind}/${x.recordId}/report`, { version: x.version, fileId });
        return last;
      }}
    >
      <p>
        <b>{tests.map((x) => x.reference).join(", ")}</b>
      </p>
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} many={false} label="Report of the laboratory" />
    </EntryForm>
  );
}
export function MissedForm({ d, tests, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Close as missed")}
      press="Send for approval"
      save={async (v, send) => {
        let last;
        for (const x of tests)
          last = await send(`qa/tests/${d.kind}/${x.recordId}/missed`, { version: x.version, reason: v.reason });
        return last;
      }}
    >
      <p>
        <b>{tests.map((x) => x.reference).join(", ")}</b>
      </p>
      <p className="siteNote">
        {t("A missed test is never typed in later. The Quality Manager closes it, and it counts as missed.")}
      </p>
      <Reason t={t} label="Why it was missed" />
    </EntryForm>
  );
}
const items = (d, tests) =>
  tests.map((x) => ({ kind: d.kind, id: x.recordId, version: x.version }));
export function DecideForm({ d, tests, action, ...props }) {
  const { t } = props,
    back = action === "return";
  return (
    <EntryForm
      {...props}
      title={back ? "Send back" : tests[0].stage === "TESTED" ? "Check" : "Approve"}
      press={back ? "Send back" : tests[0].stage === "TESTED" ? "Check" : "Approve"}
      save={(v, send) =>
        send("qa/tests/decide", {
          action,
          items: items(d, tests),
          ...(v.reason && { comment: v.reason }),
        })
      }
    >
      <p>
        <b>{tests.map((x) => x.reference).join(", ")}</b>
      </p>
      <Reason t={t} label={back ? "What to correct" : "Remark, if any"} needed={back} least={5} />
    </EntryForm>
  );
}
export function CertificateForm({ lot, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Certificate")}
      save={async (v, send) => {
        if (!files.length && !lot.certificate) throw Error("Add the certificate");
        const [fileId] = await uploadAll(actor, files);
        return send(`qa/lots/${lot.id}/certificate`, {
          version: lot.version,
          fileId,
          certificateNo: v.certificateNo,
          brand: v.brand || null,
          batchNo: v.batchNo || null,
        });
      }}
    >
      <p>
        <b>{lot.reference}</b> · {t(lot.certificateName ?? "Certificate")}
      </p>
      <FilePick {...{ actor, files, t }} projectId={lot.projectId} change={setFiles} many={false} label="Photo or PDF of the certificate" />
      <label>
        {t("Certificate number")}
        <input name="certificateNo" required maxLength={60} defaultValue={lot.certificateNo ?? ""} />
      </label>
      <label>
        {t("Brand or mill")}
        <input name="brand" maxLength={80} defaultValue={lot.brand ?? ""} />
      </label>
      <label>
        {t("Heat or batch number")}
        <input name="batchNo" maxLength={80} defaultValue={lot.batchNo ?? ""} />
      </label>
    </EntryForm>
  );
}
export function AcceptForm({ lot, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Accept lot")}
      press="Accept lot"
      save={(v, send) =>
        send(`qa/lots/${lot.id}/accept`, { version: lot.version, reason: v.reason || null })
      }
    >
      <p>
        <b>{lot.reference}</b> · {lot.item}
      </p>
      <p className="siteNote">
        {t(
          lot.acceptReason
            ? "Not every test of this lot is approved. The plan allows it with a reason."
            : lot.acceptCovered
              ? "This lot needs no test of its own. The last test of this material is approved."
              : "Every test of this lot is approved. Stores may issue it from now on.",
        )}
      </p>
      <Reason t={t} label={lot.acceptReason ? "Reason" : "Remark, if any"} needed={lot.acceptReason} />
    </EntryForm>
  );
}
export function RejectForm({ lot, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Reject lot")}
      press="Reject lot"
      save={(v, send) =>
        send(`qa/lots/${lot.id}/reject`, { version: lot.version, reason: v.reason, next: v.next })
      }
    >
      <p>
        <b>{lot.reference}</b> · {lot.item}
      </p>
      <p className="siteWarn" role="note">
        {t("What is left stays in the store and goes back to the supplier. Nothing opens a rejected lot again.")}
      </p>
      {lot.ncrChoice === "ASK" && (
        <fieldset className="optPicks">
          <legend>{t("What follows")}</legend>
          <label>
            <input type="radio" name="next" value="RETURN" required /> {t("Return only")}
          </label>
          <label>
            <input type="radio" name="next" value="NCR" /> {t("Return and NCR")}
          </label>
        </fieldset>
      )}
      <Reason t={t} />
    </EntryForm>
  );
}
