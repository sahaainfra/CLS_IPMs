import { useEffect, useState } from "react";
import {
  callType,
  certificateType,
  faultGroups,
  fileKinds,
  fileSources,
  oldParts,
  partConditions,
  partSources,
  payers,
  reasons,
  results,
  visitPath,
} from "../../../shared/serviceVisits";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { discard } from "../../platform/device/syncQueue";
import { request } from "../../platform/files/upload";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState, FieldError } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { sendVisit, visitQueue } from "./api";
import { AddBill } from "./ServiceBills";
import {
  certificateWord,
  ResultWord,
  shortDay,
  VisitRows,
} from "./ServiceVisits";

const root = "plant/service-visits";
const parts = ["Call", "Arrived", "Work and photos", "Finished?"];
// Site times are Indian time, whatever the phone is set to.
const local = (at) =>
  at ? new Date(Date.parse(at) + 19800000).toISOString().slice(0, 16) : "";
const moment = (text) => (text ? text + ":00+05:30" : null);
export const shown = (at) =>
  at
    ? new Date(at).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
const quantity = (n) =>
  (n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const plain = [
  "reason",
  "faultGroup",
  "fault",
  "firmName",
  "firmPhone",
  "firmGstin",
  "engineerName",
  "engineerPhone",
  "payer",
  "urgentReason",
  "workDone",
  "result",
  "remaining",
  "nextOn",
  "operatorSkip",
];
const linkKeys = [
  ["repairId", "repair", "repairs", "Breakdown"],
  ["jobId", "job", "jobs", "Job card"],
  ["planId", "plan", "plans", "Service plan"],
  ["previousId", "previous", "visits", "Earlier visit"],
];
/** @type {Array<[string,string,Record<string,string>]>} */
const partChoices = [
  ["Condition", "condition", partConditions],
  ["Old part", "oldPart", oldParts],
  ["Came from", "source", partSources],
];
const partText = (p) => ({
  name: p.name,
  quantity: String(p.quantityMilli / 1000),
  condition: p.condition,
  oldPart: p.oldPart,
  source: p.source,
});
const blankPart = () => ({
  name: "",
  quantity: "1",
  condition: "NEW",
  oldPart: "KEPT",
  source: "FIRM",
});
function toForm(v) {
  /** @type {Record<string,any>} */
  const form = { urgent: !!v.urgent, parts: (v.parts ?? []).map(partText) };
  for (const key of plain) form[key] = v[key] ?? "";
  for (const key of ["calledAt", "arrivedAt", "leftAt"])
    form[key] = local(v[key]);
  form.estimate = v.estimatePaise == null ? "" : String(v.estimatePaise / 100);
  form.meter = v.meterMilli == null ? "" : String(v.meterMilli / 1000);
  for (const [key, name] of linkKeys) form[key] = v.links?.[name]?.id ?? "";
  form.payer ||= "WE";
  return form;
}
// Only what was changed is sent, so a part saved on site never undoes another.
function toBody(form, before) {
  const body = {};
  for (const key of Object.keys(form)) {
    if (JSON.stringify(form[key]) === JSON.stringify(before[key])) continue;
    if (["calledAt", "arrivedAt", "leftAt"].includes(key))
      body[key] = moment(form[key]);
    else if (key === "estimate")
      body.estimatePaise =
        form.estimate === "" ? null : Math.round(Number(form.estimate) * 100);
    else if (key === "meter")
      body.meterMilli =
        form.meter === "" ? null : Math.round(Number(form.meter) * 1000);
    else if (key === "parts")
      body.parts = form.parts.map(({ quantity: n, ...p }) => ({
        ...p,
        quantityMilli: Math.round(Number(n) * 1000),
      }));
    else body[key] = form[key] === "" ? null : form[key];
  }
  return body;
}
const options = (list, t) =>
  Object.entries(list).map(([value, label]) => (
    <option key={value} value={value}>
      {t(label)}
    </option>
  ));

// --- The entry: four short parts ------------------------------------------
function Entry({ actor, t, project, machines, visit, start, go, saved }) {
  const phone = usePhone();
  const base = visit ?? start.values,
    [id] = useState(() => visit?.id ?? crypto.randomUUID());
  const [form, set] = useState(() => toForm(base)),
    [before, keep] = useState(() => (visit ? toForm(visit) : toForm({}))),
    [version, bump] = useState(visit?.version ?? 0),
    [machineId, choose] = useState(visit?.machineId ?? start.machineId ?? "");
  const [part, show] = useState(() =>
      !visit || (!visit.arrivedAt && !visit.plannedOn && !visit.callState)
        ? 0
        : !visit.arrivedAt
          ? 1
          : !visit.workDone
            ? 2
            : 3,
    ),
    [busy, wait] = useState(false),
    [error, fail] = useState(null),
    [queued, setQueued] = useState([]);
  const load = () => visitQueue(actor, id).then(setQueued, () => {});
  useEffect(() => {
    load();
    const done = () => {
      load();
      if (!visit) saved(id);
      else saved();
    };
    window.addEventListener("cls-file-queue", load);
    window.addEventListener("cls-files-synced", done);
    return () => {
      window.removeEventListener("cls-file-queue", load);
      window.removeEventListener("cls-files-synced", done);
    };
  }, [id, !!visit]);
  // The operator's check also moves the record on.
  const current = visit?.version ?? 0;
  useEffect(() => {
    if (current) bump((n) => Math.max(n, current));
  }, [current]);
  const exists = version > 0,
    lockedCall = !!visit && !visit.canEditCall;
  const input = (key, more = {}) => ({
    name: key,
    value: form[key],
    onChange: (e) => set({ ...form, [key]: e.target.value }),
    ...more,
  });
  const text = (label, key, more = {}) => (
    <label className={more.type === "tel" ? "short" : undefined}>
      {t(label)}
      <input {...input(key, { maxLength: 200, ...more })} />
      <FieldError error={error} name={key} t={t} />
    </label>
  );
  const long = (label, key, max) => (
    <label className="full">
      {t(label)}
      <textarea rows={2} {...input(key, { maxLength: max })} />
      <FieldError error={error} name={key} t={t} />
    </label>
  );
  const pick = (label, key, list, more = {}) => (
    <label className="short">
      {t(label)}
      <select {...input(key, more)}>
        {!form[key] && <option value="" />}
        {options(list, t)}
      </select>
      <FieldError error={error} name={key} t={t} />
    </label>
  );
  async function run(action) {
    wait(true);
    fail(null);
    try {
      return await action();
    } catch (e) {
      fail(e);
      const section = {
        machineId: 0,
        reason: 0,
        faultGroup: 0,
        fault: 0,
        urgentReason: 0,
        firmGstin: 0,
        estimatePaise: 0,
        arrivedAt: 1,
        leftAt: 1,
        meterMilli: 1,
        parts: 2,
        remaining: 3,
        nextOn: 3,
      }[Object.keys(e.fields ?? {})[0]];
      if (section !== undefined) show(section);
      return null;
    } finally {
      wait(false);
    }
  }
  // True when the server has the entry, false when it waits for the network.
  async function store() {
    const body = toBody(form, before);
    if (exists && !Object.keys(body).length) return true;
    const result = await sendVisit(actor, {
      id,
      path: exists ? root + "/" + id : root,
      method: exists ? "PATCH" : "POST",
      body: exists
        ? { projectId: project, version, ...body }
        : { projectId: project, id, machineId, ...body },
    });
    keep(form);
    bump(result.queued ? version + 1 : result.result.version);
    return !result.queued;
  }
  const save = () =>
    run(async () => {
      if (!(await store())) return;
      if (part < 3 && phone) show(part + 1);
      saved(visit ? undefined : id);
    });
  const send = (path) =>
    run(async () => {
      if (!(await store())) return;
      await api(root + "/" + id + "/" + path, {
        method: "POST",
        body: { projectId: project },
      });
      saved(id);
    });
  const photo = (kind, source) => (attachment) =>
    run(async () => {
      if (!exists) throw Error("Save the visit before adding photos");
      await sendVisit(
        actor,
        {
          id,
          path: root + "/" + id + "/files",
          method: "POST",
          body: { projectId: project, kind, source },
        },
        attachment,
      );
    });
  const changePart = (i, key, value) =>
    set({
      ...form,
      parts: form.parts.map((p, n) => (n === i ? { ...p, [key]: value } : p)),
    });
  const files = visit?.files ?? [],
    done = form.result === "COMPLETED";
  const sections = [
    <>
      {!visit && (
        <label className="full">
          {t("Machine")}
          <select
            name="machineId"
            disabled={exists}
            value={machineId}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{t("Choose a machine")}</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <FieldError error={error} name="machineId" t={t} />
        </label>
      )}
      <fieldset disabled={lockedCall} className="fields full">
        {pick("Reason", "reason", reasons)}
        {pick("Fault group", "faultGroup", faultGroups)}
        <label className="full">
          {t("What is wrong")}
          <input {...input("fault", { maxLength: 200 })} />
          <FieldError error={error} name="fault" t={t} />
        </label>
      </fieldset>
      {text("Service firm", "firmName")}
      {text("Firm phone", "firmPhone", { type: "tel", maxLength: 20 })}
      {text("Engineer", "engineerName")}
      {text("Engineer phone", "engineerPhone", { type: "tel", maxLength: 20 })}
      {text("GSTIN", "firmGstin", { maxLength: 15 })}
      {text("Called at", "calledAt", { type: "datetime-local" })}
      <fieldset disabled={lockedCall} className="fields full">
        <label className="short">
          {t("Estimate (₹)")}
          <input
            {...input("estimate", {
              type: "number",
              min: "0",
              step: "0.01",
              inputMode: "decimal",
            })}
          />
          {visit?.hasEstimate && visit.estimatePaise === undefined && (
            <small>{t("Estimate recorded")}</small>
          )}
          <FieldError error={error} name="estimatePaise" t={t} />
        </label>
        {pick("Who pays", "payer", payers)}
        <label className="short">
          {t("Urgent call")}
          <select
            name="urgent"
            value={form.urgent ? "Yes" : "No"}
            onChange={(e) => set({ ...form, urgent: e.target.value === "Yes" })}
          >
            <option value="No">{t("No")}</option>
            <option value="Yes">{t("Yes")}</option>
          </select>
        </label>
        {(form.urgent || form.urgentReason || form.arrivedAt) &&
          text("Why it is urgent", "urgentReason")}
      </fieldset>
      {visit?.choices &&
        linkKeys.map(
          ([key, , list, label]) =>
            visit.choices[list].length > 0 && (
              <label key={key}>
                {t(label)}
                <select {...input(key)}>
                  <option value="">{t("None")}</option>
                  {visit.choices[list].map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <FieldError error={error} name={key} t={t} />
              </label>
            ),
        )}
      {visit?.canSendCall && (
        <button
          type="button"
          className="full"
          disabled={busy}
          onClick={() => send("call/submit")}
        >
          {t("Ask for authorisation")}
        </button>
      )}
    </>,
    <>
      {text("Arrived at", "arrivedAt", { type: "datetime-local" })}
      {text("Left at", "leftAt", { type: "datetime-local" })}
      <label>
        {t("Meter reading")} {visit?.meterUnit === "KM" ? "km" : "h"}
        <input
          {...input("meter", {
            type: "number",
            min: "0",
            step: "0.001",
            inputMode: "decimal",
          })}
        />
        <FieldError error={error} name="meterMilli" t={t} />
      </label>
    </>,
    <>
      {long("Work done", "workDone", 1000)}
      <div className="visitPhotos full">
        {!exists && <p>{t("Save the visit before adding photos")}</p>}
        {exists &&
          Object.entries(fileKinds).map(([kind, label]) => (
            <div key={kind} className="visitPhoto">
              <b>{t(label)}</b>
              <Pictures
                t={t}
                files={files.filter((f) => f.kind === kind)}
                refresh={saved}
              />
              <div className="chips">
                <PhotoPicker
                  label={t("Take photo")}
                  language={actor.language}
                  context={{ projectId: project, purpose: "OTHER" }}
                  receive={photo(kind, "CAMERA")}
                />
                <PhotoPicker
                  gallery
                  label={t("Gallery")}
                  language={actor.language}
                  context={{ projectId: project, purpose: "OTHER" }}
                  receive={photo(kind, "GALLERY")}
                />
              </div>
            </div>
          ))}
      </div>
      <div className="visitParts full">
        <b>{t("Parts used")}</b>
        {form.parts.map((p, i) => (
          <fieldset key={i} className="fields">
            <label>
              {t("Part name")}
              <input
                maxLength={200}
                value={p.name}
                onChange={(e) => changePart(i, "name", e.target.value)}
              />
            </label>
            <label>
              {t("Quantity")}
              <input
                type="number"
                min="0.001"
                step="0.001"
                inputMode="decimal"
                value={p.quantity}
                onChange={(e) => changePart(i, "quantity", e.target.value)}
              />
            </label>
            {partChoices.map(([label, key, list]) => (
              <label key={key} className="short">
                {t(label)}
                <select
                  value={p[key]}
                  onChange={(e) => changePart(i, key, e.target.value)}
                >
                  {options(list, t)}
                </select>
              </label>
            ))}
            <button
              type="button"
              onClick={() =>
                set({ ...form, parts: form.parts.filter((_, n) => n !== i) })
              }
            >
              {t("Remove")}
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          onClick={() => set({ ...form, parts: [...form.parts, blankPart()] })}
        >
          {t("Add part")}
        </button>
        <FieldError error={error} name="parts" t={t} />
      </div>
    </>,
    <>
      <div className="visitResults full" role="group" aria-label={t("Result")}>
        {Object.entries(results).map(([key, label]) => (
          <button
            type="button"
            key={key}
            data-result={key}
            aria-pressed={form.result === key}
            onClick={() => set({ ...form, result: key })}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {form.result && !done && (
        <>
          {long("What is left", "remaining", 500)}
          {text("Next visit date", "nextOn", { type: "date" })}
        </>
      )}
      {(visit?.operator.state === "NONE" || form.operatorSkip) &&
        text("Why there is no operator's check", "operatorSkip")}
      {visit?.canSubmit && visit.missing.length > 0 && (
        <p className="full visitMissing" role="status">
          {t("Still needed")}: {visit.missing.map(t).join(", ")}
        </p>
      )}
      {visit?.canSubmit && !visit.missing.length && (
        <button
          type="button"
          className="full"
          disabled={busy}
          onClick={() => send("submit")}
        >
          {t("Submit for certificate")}
        </button>
      )}
    </>,
  ];
  const saveButton = (
    <button
      className="primary"
      type="submit"
      form="visitEntry"
      disabled={
        busy || !machineId || !form.reason || !form.faultGroup || !form.fault
      }
    >
      {t("Save")}
    </button>
  );
  return (
    <form
      id="visitEntry"
      className="visitEntry stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {phone && (
        <nav className="visitSteps">
          {parts.map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={i === part}
              onClick={() => show(i)}
            >
              {t(name)}
            </button>
          ))}
        </nav>
      )}
      {queued.map((item) => (
        <p className="panel padBox" role="status" key={item.key}>
          {t(item.blocked ? "Check queued entry" : "Queued for sync")}{" "}
          {item.blocked && (
            <button type="button" onClick={() => discard(item)}>
              {t("Discard")}
            </button>
          )}
        </p>
      ))}
      <div className="visitParts4">
        {sections.map(
          (content, i) =>
            (!phone || i === part) && (
              <section key={i} className="panel padBox">
                <h2>{t(parts[i])}</h2>
                <div className="fields">{content}</div>
              </section>
            ),
        )}
      </div>
      {error && <p role="alert">{t(error.message)}</p>}
      <div className="nonphone plantSave">{saveButton}</div>
      <PhoneActionBar t={t}>{saveButton}</PhoneActionBar>
    </form>
  );
}

// --- Photos ---------------------------------------------------------------
export function Pictures({ files, t, refresh = undefined, label = "" }) {
  const [error, fail] = useState("");
  async function remove(f) {
    try {
      await request(
        "record-files/" + f.linkId,
        "DELETE",
        { reason: "Replaced before submit" },
        crypto.randomUUID(),
      );
      refresh();
    } catch {
      fail("Request failed");
    }
  }
  if (!files.length) return <small>{t("No photo yet")}</small>;
  return (
    <div className="visitPictures">
      {files.map((f) => (
        <figure key={f.id}>
          <a href={f.downloadUrl} target="_blank" rel="noreferrer">
            {f.image ? (
              <img src={f.previewUrl} alt={label || t(fileKinds[f.kind])} />
            ) : (
              f.name
            )}
          </a>
          <figcaption>
            {[f.by, shown(f.at), f.source && t(fileSources[f.source])]
              .filter(Boolean)
              .join(" · ")}
          </figcaption>
          {refresh && f.canRemove && (
            <button type="button" onClick={() => remove(f)}>
              {t("Remove")}
            </button>
          )}
        </figure>
      ))}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}

// --- The record -----------------------------------------------------------
export function Facts({ rows, t }) {
  return (
    <dl className="facts">
      {rows
        .filter(([, value]) => value != null && value !== "")
        .map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
function Alerts({ v, t, open }) {
  return (
    <>
      {v.cover.map((c) => (
        <p key={c.type} className="visitNote" role="note">
          {c.type === "WARRANTY"
            ? t("Under warranty till") + " " + shortDay(c.till)
            : t("AMC with") +
              " " +
              c.issuer +
              " · " +
              t("till") +
              " " +
              shortDay(c.till)}
        </p>
      ))}
      {v.cameAgainOf && (
        <p className="visitNote warn" role="note">
          {t("Came again")} · {v.cameAgainOf.days} {t("days after")}{" "}
          <button type="button" onClick={() => open(v.cameAgainOf.id)}>
            {v.cameAgainOf.number}
          </button>
        </p>
      )}
    </>
  );
}
function OperatorCheck({ v, t, refresh }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(null);
  async function answer(works) {
    wait(true);
    try {
      await api(root + "/" + v.id + "/operator-check", {
        method: "POST",
        body: { projectId: v.projectId, works },
      });
      refresh();
    } catch (e) {
      fail(e);
      wait(false);
    }
  }
  return (
    <section className="panel padBox visitCheck">
      <h2>{t("Does the machine work?")}</h2>
      <div className="visitAnswer">
        <button
          className="primary"
          disabled={busy}
          onClick={() => answer(true)}
        >
          {t("It works")}
        </button>
        <button disabled={busy} onClick={() => answer(false)}>
          {t("It does not work")}
        </button>
      </div>
      {error && <p role="alert">{t(error.message)}</p>}
    </section>
  );
}
const operatorWord = (o, t) =>
  o.state === "CHECKED"
    ? [t(o.works ? "It works" : "It does not work"), o.by, shown(o.at)].join(
        " · ",
      )
    : o.state === "SKIPPED"
      ? t(o.reason)
      : o.state === "WAITING"
        ? t("Waiting") + " · " + o.names.join(", ")
        : null;
function Record({ v, t, actor, go, follow, refresh, editing }) {
  const open = (id) => go(visitPath, "All", id, v.projectId);
  const pictures = (kind) => v.files.filter((f) => f.kind === kind);
  const others = ["OLD_PARTS", "METER"].filter((k) => pictures(k).length);
  return (
    <>
      {v.canCheck && <OperatorCheck {...{ v, t, refresh }} />}
      <div className="visitRecord">
        {!editing && (
          <>
            <section className="panel padBox">
              <h2>{t("The call")}</h2>
              <Facts
                t={t}
                rows={[
                  ["Reason", t(reasons[v.reason])],
                  ["Fault group", t(faultGroups[v.faultGroup])],
                  ["Fault", v.fault],
                  ["Service firm", v.firm],
                  ["Firm phone", v.firmPhone],
                  ["GSTIN", v.firmGstin],
                  ["Engineer", v.engineer],
                  ["Engineer phone", v.engineerPhone],
                  ["Called at", shown(v.calledAt)],
                  [
                    "Estimate",
                    v.estimatePaise != null
                      ? cash(v.estimatePaise)
                      : v.hasEstimate && t("Estimate recorded"),
                  ],
                  ["Who pays", t(payers[v.payer])],
                  ["Urgent call", v.urgent && v.urgentReason],
                  [
                    "Call authorisation",
                    v.authorisedAt
                      ? t(
                          v.authorisedAfter
                            ? "Authorised after the visit"
                            : "Authorised",
                        ) +
                        " · " +
                        shown(v.authorisedAt)
                      : t("Not authorised yet"),
                  ],
                  ["Recorded by", v.maker],
                  ...linkKeys.map(([, name, , label]) => [
                    label,
                    v.links[name]?.label,
                  ]),
                ].map(([label, value]) => [label, value || null])}
              />
            </section>
            <section className="panel padBox">
              <h2>{t("The work")}</h2>
              <Facts
                t={t}
                rows={[
                  ["Arrived at", shown(v.arrivedAt)],
                  ["Left at", shown(v.leftAt)],
                  [
                    "Meter reading",
                    v.meterMilli == null
                      ? null
                      : quantity(v.meterMilli) +
                        (v.meterUnit === "KM" ? " km" : " h"),
                  ],
                  ["Work done", v.workDone],
                  ["Result", v.result && <ResultWord v={v} t={t} />],
                  ["What is left", v.remaining],
                  ["Next visit", v.nextOn && shortDay(v.nextOn)],
                  ["Operator's check", v.result && operatorWord(v.operator, t)],
                ]}
              />
              {v.parts.length > 0 && (
                <>
                  <h3>{t("Parts used")}</h3>
                  <ul className="visitPartList">
                    {v.parts.map((p, i) => (
                      <li key={i}>
                        <b>{p.name}</b> · {quantity(p.quantityMilli)}
                        <small>
                          {[
                            t(partConditions[p.condition]),
                            t("Old part") + ": " + t(oldParts[p.oldPart]),
                            t(partSources[p.source]),
                          ].join(" · ")}
                        </small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            <section className="panel padBox visitWide">
              <div className="visitSide">
                {["BEFORE", "AFTER", "REPORT", ...others].map((kind) => (
                  <div key={kind}>
                    <h2>{t(fileKinds[kind])}</h2>
                    <Pictures files={pictures(kind)} t={t} />
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
        {v.certificateState && (
          <section className="stack">
            <h2>{t("Certificate")}</h2>
            <ApprovalProtocol
              docType={certificateType}
              docId={v.id}
              language={actor.language}
              onChange={refresh}
            />
          </section>
        )}
        {v.callState && (
          <section className="stack">
            <h2>{t("Call authorisation")}</h2>
            <ApprovalProtocol
              docType={callType}
              docId={v.id}
              language={actor.language}
              onChange={refresh}
            />
          </section>
        )}
        {v.earlier.length > 0 && (
          <section className="panel worklist plantRows">
            <h2 className="groupTitle">
              {t("Earlier visits of this machine")}
            </h2>
            <VisitRows rows={v.earlier} t={t} open={(x) => open(x.id)} />
          </section>
        )}
      </div>
      {v.closeBreakdown && (
        <section className="panel padBox stack">
          <h2>{t("Close the breakdown")}</h2>
          <p>
            {t(
              "The work is certified. The breakdown closes with its own approval.",
            )}
          </p>
          <ApprovalProtocol
            docType="PLANT_RECORD"
            docId={v.closeBreakdown}
            language={actor.language}
            onChange={refresh}
          />
        </section>
      )}
      <nav className="plantLinks">
        <AddBill
          {...{ actor, go }}
          project={v.projectId}
          machine={v.machineId}
          link={"visit:" + v.id}
        />
        {v.canRecord && (
          <button
            onClick={() =>
              go(visitPath, "All", "", v.projectId, {
                tab: "new",
                by: "copy:" + v.id,
              })
            }
          >
            {t("Add another machine")}
          </button>
        )}
        {v.machineLink && (
          <button onClick={() => follow(v.machineLink)}>
            {t("Open the machine")}
          </button>
        )}
      </nav>
    </>
  );
}
const fromEngineer = [
  "reason",
  "engineerPhone",
  "firmPhone",
  "firmGstin",
  "calledAt",
  "arrivedAt",
  "leftAt",
];
function useStart(actor, f, scope) {
  const [kind, id] = f.by
    ? [f.by.slice(0, f.by.indexOf(":")), f.by.slice(f.by.indexOf(":") + 1)]
    : [];
  const copy = useServerData(
    kind === "copy" && actor.userId,
    root + "/" + id,
    scope,
  );
  if (kind === "copy") {
    const v = copy.data;
    if (!v) return copy.error ? { error: copy.error } : null;
    return {
      project: v.projectId,
      values: {
        ...Object.fromEntries(fromEngineer.map((k) => [k, v[k]])),
        firmName: v.firm,
        engineerName: v.engineer,
      },
    };
  }
  return {
    machineId: f.category,
    values: {
      fault: f.search,
      ...(kind === "repair"
        ? { reason: "BREAKDOWN", links: { repair: { id } } }
        : kind === "job"
          ? { reason: "SCHEDULED", links: { job: { id } } }
          : {}),
    },
  };
}
export default function ServiceVisit({ actor, route, scope, go, follow, t }) {
  const [attempt, again] = useState(0),
    f = route.listParams,
    creating = !route.id;
  const refresh = () => again((n) => n + 1);
  const { data: v, error } = useServerData(
    !creating && actor.userId,
    root + "/" + route.id,
    scope,
    undefined,
    String(attempt),
    true,
  );
  const list = useServerData(creating && actor.userId, root, scope, {
      size: "1",
    }),
    start = useStart(actor, f, scope);
  const fail = error || (creating && (list.error || start?.error));
  const machines = (list.data?.machines ?? []).filter((m) =>
    list.data.canRecord.includes(m.projectId),
  );
  // An entry belongs to the project of its machine.
  const [chosen, chooseProject] = useState("");
  const projects = [...new Set(machines.map((m) => m.projectId))];
  const project =
    v?.projectId ??
    start?.project ??
    machines.find((m) => m.id === f.category)?.projectId ??
    (chosen || projects[0]);
  const phone = usePhone(),
    [label, tone] = v ? certificateWord(v) : [""];
  return (
    <section className="plantRegister plantOps visits stack">
      <PageHeader
        t={t}
        title={
          v
            ? v.number + " · " + v.machine
            : t(creating ? "New visit" : "Service engineer visit")
        }
        parent={t("Service engineer visits")}
        back={() => go(visitPath, "All", "", scope)}
        status={v && !phone ? t(label) : null}
        project={
          creating && !f.category && projects.length > 1 ? (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={project}
              onChange={(e) => chooseProject(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          ) : null
        }
      />
      {fail ? (
        <>
          <ApiState error={fail} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : (creating ? !list.data || !start : !v) ? (
        <div role="status" className="setupLoading" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : (
        <>
          {v && phone && (
            <p className="visitWaiting">
              <span className={"status " + tone}>{t(label)}</span>
            </p>
          )}
          {v?.waiting && (
            <p className="visitWaiting">
              {t("Waiting for")}{" "}
              <b>{v.waiting.names.join(", ") || t(v.waiting.step)}</b> ·{" "}
              {t(v.waiting.step)}
              {v.nextOn && " · " + t("Next visit") + " " + shortDay(v.nextOn)}
            </p>
          )}
          {v && (
            <Alerts
              v={v}
              t={t}
              open={(id) => go(visitPath, "All", id, v.projectId)}
            />
          )}
          {(creating || v.canEdit) && (
            <Entry
              key={creating ? project : v.id}
              {...{ actor, t, project, start, go }}
              visit={
                v && {
                  ...v,
                  firmName: v.firm,
                  engineerName: v.engineer,
                }
              }
              machines={machines.filter((m) => m.projectId === project)}
              saved={(id) =>
                id && id !== route.id
                  ? go(visitPath, "All", id, project, {}, true)
                  : refresh()
              }
            />
          )}
          {v && (
            <Record
              {...{ v, t, actor, go, follow, refresh }}
              editing={v.canEdit}
            />
          )}
        </>
      )}
    </section>
  );
}
