// The forms of a sample for an outside laboratory: pack, send, arrived, report, file, and
// the forms of a witness: the notice and the signed page.
import { useState } from "react";
import { clientLevels } from "../../../shared/qaContract";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { rupees } from "../site/deskParts";
import { isoOf, Levels, localNow, ProjectPick } from "./contractParts";
import { limitWords } from "./testForms";
import { EntryForm, FilePick, milli, planWord, uploadAll } from "./testParts";
import { materialWord } from "./TestPlans";
const empty = (v) => (v === undefined || v === "" ? undefined : v);
const Names = ({ x }) => (
  <p>
    <b>{x.reference}</b> · {x.title}
  </p>
);
const When = ({ name, label, t, value = localNow() }) => (
  <label>
    {t(label)}
    <input name={name} type="datetime-local" required max={localNow()} defaultValue={value} />
  </label>
);
const testWords = (x, t) =>
  x.kind === "cube" ? `${t("Cubes")} ${x.test} ${t("days")} · ${x.title}` : `${materialWord(x.material, t)} · ${planWord(x.title, t)}`;
// What goes, in one package: tests of the tracker, or a sample of its own.
export function PackForm({ projects, project, chosen = null, ...props }) {
  const { t, actor } = props,
    [code, pick] = useState(projects.some((p) => p.code === project) ? project : projects[0].code),
    [tests, setTests] = useState(chosen ?? []),
    [files, setFiles] = useState([]),
    [find, search] = useState(""),
    [own, setOwn] = useState(false),
    { data } = useServerData(true, "qa/external-samples/choices", "", { projectId: code }, "", true),
    first = data?.tests.find((x) => x.id === tests[0]),
    words = find.trim().toLowerCase(),
    shown = (data?.tests ?? [])
      .filter((x) => tests.includes(x.id) || ((!first || x.material === first.material) && (!words || (x.reference + " " + x.title + " " + x.element).toLowerCase().includes(words))))
      .slice(0, 30),
    [laboratory, setLaboratory] = useState(""),
    labs = data?.laboratories ?? [],
    lab = laboratory || (labs.length === 1 ? labs[0].id : "");
  return (
    <EntryForm
      {...props}
      wide
      title={t("Pack and send")}
      press="Seal the package"
      save={async (v, send) => {
        if (!own && !tests.length) throw Error("Choose the tests");
        if (!files.length) throw Error("Add a photo of the sealed sample");
        return send("qa/external-samples", {
          projectId: code,
          tests: own ? [] : data.tests.filter((x) => tests.includes(x.id)).map((x) => ({ kind: x.kind, id: x.id })),
          title: v.title,
          testAsked: v.testAsked,
          pieces: Number(v.pieces),
          pieceUnit: v.pieceUnit,
          element: empty(v.element) ?? first?.element,
          sealNo: v.sealNo,
          laboratoryId: lab,
          orderId: empty(v.orderId),
          ncrId: empty(v.ncrId),
          sampledOn: empty(v.sampledOn),
          photoIds: await uploadAll(actor, files),
        });
      }}
    >
      {projects.length > 1 && (
        <ProjectPick
          {...{ projects, t }}
          value={code}
          change={(c) => {
            pick(c);
            setTests([]);
            setLaboratory("");
          }}
        />
      )}
      <label className="qaCheck">
        <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        {t("A sample without a test in the tracker, for example cores")}
      </label>
      {!own && (
        <fieldset className="contractPick">
          <legend>{t("Tests of this package")}</legend>
          <input type="search" aria-label={t("Search tests")} placeholder={t("Search tests")} value={find} onChange={(e) => search(e.target.value)} />
          {data && !shown.length && <p role="status">{t("No sample waits here. Take the sample first.")}</p>}
          <div className="contractChoices">
            {shown.map((x) => (
              <label key={x.id} className="qaCheck">
                <input
                  type="checkbox"
                  checked={tests.includes(x.id)}
                  onChange={(e) => setTests(e.target.checked ? [...tests, x.id] : tests.filter((i) => i !== x.id))}
                />
                <span>
                  {x.reference} · {testWords(x, t)}
                  <small>
                    {t("Test due")} {fullDate(x.dueOn)}
                    {x.asked && " · " + t("Asked for by the contract")}
                  </small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label>
        {t("What is sent")}
        <input name="title" required maxLength={200} key={tests[0] ?? "own"} defaultValue={first && !own ? first.element : ""} />
      </label>
      <label>
        {t("Test that is asked for")}
        <input name="testAsked" required maxLength={200} key={tests[0] ?? "own"} defaultValue={first && !own ? (first.kind === "cube" ? `${t("Compressive strength")} ${first.test} ${t("days")}` : planWord(first.title, t)) : ""} />
      </label>
      <div className="sitePair">
        <label>
          {t("Pieces")}
          <input name="pieces" type="number" inputMode="numeric" min="1" max="1000" required defaultValue={tests.length || 1} key={tests.length} />
        </label>
        <label>
          {t("What the pieces are")}
          <input name="pieceUnit" required maxLength={40} placeholder={t("cube samples, bars, cores")} />
        </label>
      </div>
      {own && (
        <>
          <div className="sitePair">
            <label>
              {t("Sample taken on")}
              <input name="sampledOn" type="date" required max={data?.today} defaultValue={data?.today} />
            </label>
            <label>
              {t("Place")}
              <input name="element" maxLength={200} required />
            </label>
          </div>
          <label>
            {t("NCR")}
            <select name="ncrId" defaultValue="">
              <option value="">{t("None")}</option>
              {(data?.ncrs ?? []).map((n) => (
                <option key={n.id} value={n.id}>
                  {n.reference} · {n.location}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        {t("Laboratory")}
        <select required value={lab} onChange={(e) => setLaboratory(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {labs.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Order of the laboratory")}
        <select name="orderId" defaultValue="">
          <option value="">{t("None")}</option>
          {(data?.orders ?? [])
            .filter((o) => !lab || !o.laboratoryId || o.laboratoryId === lab)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.reference} · {o.title} · {rupees(o.amountPaise)}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t("Seal number")}
        <input name="sealNo" required maxLength={40} autoCapitalize="characters" />
      </label>
      <FilePick {...{ actor, files, t }} projectId={code} change={setFiles} label="Photo of the sealed sample" />
    </EntryForm>
  );
}
export const SendForm = ({ d, ...props }) => (
  <EntryForm
    {...props}
    title={props.t("Send to laboratory")}
    press="Send"
    save={(v, send) =>
      send(`qa/external-samples/${d.id}/stage`, {
        to: "SENT",
        version: d.version,
        at: isoOf(v.at),
        carrier: v.carrier,
        expectedOn: empty(v.expectedOn),
      })
    }
  >
    <Names x={d} />
    <When name="at" label="Sent at" t={props.t} />
    <label>
      {props.t("Who takes the sample")}
      <input name="carrier" required maxLength={120} placeholder={props.t("Own vehicle, courier, or the laboratory")} />
    </label>
    <label>
      {props.t("Report expected on")}
      <input name="expectedOn" type="date" min={d.today} />
      <small>{props.t("Empty: worked out from the days of the laboratory in the contract rules")}</small>
    </label>
  </EntryForm>
);
export const ArriveForm = ({ d, ...props }) => (
  <EntryForm
    {...props}
    title={props.t("Arrived at the laboratory")}
    save={(v, send) =>
      send(`qa/external-samples/${d.id}/stage`, { to: "AT_LAB", version: d.version, at: isoOf(v.at), labReceipt: empty(v.labReceipt) })
    }
  >
    <Names x={d} />
    <When name="at" label="Arrived at" t={props.t} />
    <label>
      {props.t("Receipt number of the laboratory")}
      <input name="labReceipt" maxLength={60} />
    </label>
  </EntryForm>
);
const Passed = ({ name, t }) => (
  <label>
    {t("Result")}
    <select name={name} required defaultValue="">
      <option value="">{t("Choose")}</option>
      <option value="yes">{t("Passed")}</option>
      <option value="no">{t("Failed")}</option>
    </select>
  </label>
);
// A test with a limit for every value is judged by the server; without one a person says it.
const judged = (x) => x.limits.length > 0 && x.limits.every((l) => l.least !== null || l.most !== null);
export function ReportForm({ d, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]),
    waiting = d.tests.filter((x) => x.stage === "SENT");
  return (
    <EntryForm
      {...props}
      wide
      title={t("Enter the report")}
      save={async (v, send) => {
        const [fileId] = await uploadAll(actor, files);
        return send(`qa/external-samples/${d.id}/stage`, {
          to: "REPORT",
          version: d.version,
          reportNo: v.reportNo,
          reportOn: v.reportOn,
          fileId,
          result: empty(v.result),
          ...(d.tests.length
            ? {
                results: waiting.map((x) => ({
                  id: x.recordId,
                  testedOn: empty(v["on-" + x.recordId]),
                  ...(x.kind === "cube"
                    ? { strengthsMilli: [0, 1, 2].map((i) => milli(v[`s${i}-${x.recordId}`])) }
                    : {
                        values: Object.fromEntries(x.limits.map((l) => [l.key, milli(v[l.key + "-" + x.recordId])])),
                        passed: judged(x) ? undefined : v["ok-" + x.recordId] === "yes",
                      }),
                })),
              }
            : { passed: v.passed === "yes" }),
        });
      }}
    >
      <Names x={d} />
      <div className="sitePair">
        <label>
          {t("Report number")}
          <input name="reportNo" required maxLength={60} />
        </label>
        <label>
          {t("Date of the report")}
          <input name="reportOn" type="date" required max={d.today} defaultValue={d.today} />
        </label>
      </div>
      {waiting.map((x) => (
        <fieldset key={x.id} className="qaCube" data-result={x.reference}>
          <legend>
            {x.reference} · {x.kind === "cube" ? `${x.ageDays} ${t("days")}` : planWord(x.title, t)}
          </legend>
          <label>
            {t("Tested on")}
            <input name={"on-" + x.recordId} type="date" required max={d.today} min={x.kind === "cube" ? x.dueOn : undefined} defaultValue={d.today} />
          </label>
          {x.kind === "cube"
            ? [0, 1, 2].map((i) => (
                <label key={i}>
                  {`${t("Cube")} ${i + 1}, MPa`}
                  <input name={`s${i}-${x.recordId}`} type="number" inputMode="decimal" step="0.001" min="0.001" max="200" required />
                </label>
              ))
            : x.limits.map((l) => (
                <label key={l.key}>
                  {t(l.label)}, {l.unit}
                  <input name={l.key + "-" + x.recordId} type="number" inputMode="decimal" step="0.001" required />
                  <small>{limitWords(l, t)}</small>
                </label>
              ))}
          {x.kind !== "cube" && !judged(x) && <Passed name={"ok-" + x.recordId} t={t} />}
        </fieldset>
      ))}
      {!d.tests.length && <Passed name="passed" t={t} />}
      <label>
        {t(d.tests.length ? "Remark" : "Result in words")}
        <textarea name="result" rows={2} maxLength={500} required={!d.tests.length} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} label="File of the report" many={false} />
      <p className="siteNote">{t("The file may come later. Nobody checks the report before it is there.")}</p>
    </EntryForm>
  );
}
export function FileForm({ d, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Upload report")}
      save={async (_, send) => {
        if (!files.length) throw Error("Add the file of the report");
        const [fileId] = await uploadAll(actor, files);
        return send(`qa/external-samples/${d.id}/stage`, { to: "FILE", version: d.version, fileId });
      }}
    >
      <Names x={d} />
      <FilePick {...{ actor, files, t }} projectId={d.projectId} change={setFiles} label="File of the report" many={false} />
    </EntryForm>
  );
}
// ---------- the client ----------
export const InviteForm = ({ rule, next, ...props }) => (
  <EntryForm
    {...props}
    title={props.t("Invite to the next one")}
    press="Send the notice"
    save={(v, send) => {
      const e = rule.next.find((x) => x.id === v.id);
      return send("qa/witness-notices", {
        projectId: rule.projectId,
        what: rule.what,
        kind: e.kind,
        id: e.id,
        levels: rule.by,
        at: isoOf(v.at),
        place: v.place,
      });
    }}
  >
    <p>
      <b>{rule.by.map((k) => props.t(clientLevels[k])).join(" / ")}</b>
    </p>
    <label>
      {props.t("Sample or test")}
      <select name="id" required defaultValue={next.id}>
        {rule.next.map((x) => (
          <option key={x.id} value={x.id}>
            {x.title} · {fullDate(x.day)}
          </option>
        ))}
      </select>
    </label>
    <label>
      {props.t("Date and time")}
      <input name="at" type="datetime-local" required min={localNow()} defaultValue={next.day + "T10:00"} />
    </label>
    <label>
      {props.t("Place")}
      <input name="place" required maxLength={200} defaultValue={next.place} />
    </label>
    <p className="siteNote">
      {props.t("It stands on the page of the client at once.")}
      {rule.noticeHours ? ` ${props.t("Notice of the contract")}: ${rule.noticeHours} ${props.t("hours")}.` : ""}
    </p>
  </EntryForm>
);
export function WitnessForm({ rule, row, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]);
  return (
    <EntryForm
      {...props}
      title={t("Signed page of the register")}
      save={async (v, send) => {
        if (!files.length) throw Error("Add the signed page");
        const [evidenceFileId] = await uploadAll(actor, files);
        return send("qa/witnesses", {
          projectId: rule.projectId,
          what: rule.what,
          kind: row.kind,
          id: row.id,
          witness: { level: v.level, person: v.person, at: isoOf(row.day + "T" + v.time), evidenceFileId },
        });
      }}
    >
      <p>
        <b>{row.title}</b> · {fullDate(row.day)}
      </p>
      <Levels t={t} />
      <label>
        {t("Name")}
        <input name="person" required maxLength={100} />
      </label>
      <label>
        {t("Time")}
        <input name="time" type="time" required />
      </label>
      <FilePick {...{ actor, files, t }} projectId={rule.projectId} change={setFiles} label="Scan of the signed page" many={false} />
      <p className="siteNote">{t("It counts after the Quality Manager has confirmed it.")}</p>
    </EntryForm>
  );
}
