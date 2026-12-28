import { DeskSection } from "../../platform/workdesk/DeskParts";
import { History as SectionHistory } from "lucide-react";
import { Files } from "lucide-react";
import { marks } from "./people";
import { WorkerForm } from "./Labour";
import { useState } from "react";
import { Overlay } from "../../platform/shell/ShellParts";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { uploadFile } from "../../platform/files/upload";
import { Checklist } from "./Directory";
import { hr } from "./index";
import {
  PayFields,
  StaffPay,
  StaffStatus,
  partsOf,
  payBody,
  payReady,
  usePay,
} from "./Joining";

export function EmployeeForm({
  data,
  route,
  t,
  go,
  busy,
  save,
  person = undefined,
  cancel = undefined,
}) {
  const [code, set] = useState(person?.designationId || "");
  const d = data.designations.find((d) => d.code === code);
  const [project, choose] = useState(
      person?.project || route.project || data.projects[0].code,
    ),
    [joined, join] = useState(person?.joined || ""),
    pay = usePay(person?.pay?.entry),
    // A person who is already approved changes pay in a separate request.
    joining = !person || !!person.approval,
    components = partsOf(data.components || [], project, pay.from || joined);
  function submit(e) {
    e.preventDefault();
    const { name, reason } = Object.fromEntries(new FormData(e.currentTarget));
    const body = {
      name,
      joined,
      ...(reason ? { reason } : {}),
      ...(joining
        ? {
            pay: payBody(pay, components, joined),
            submit: e.nativeEvent.submitter?.value === "submit",
          }
        : {}),
      projectId: project,
      designationId: code,
      version: person?.version,
    };
    save(
      person ? "employees/" + person.id : "employees",
      person ? "PUT" : "POST",
      body,
      (result) => {
        if (cancel) cancel(true);
        else go(hr[4].path, "All", result.id, result.project);
      },
    );
  }
  return (
    <form className="panel padBox fields" onSubmit={submit}>
      <label>
        {t("Full name")}
        <input
          name="name"
          required
          maxLength={80}
          pattern=".*\S.*"
          defaultValue={person?.name}
        />
      </label>
      <label>
        {t("Designation")}
        <input
          list="jobs"
          required={
            data.designationRequired && (!person || !!person.designationId)
          }
          value={code}
          onChange={(e) => set(e.target.value)}
          placeholder={t("Search name or code")}
          title={t("Select a matching code")}
        />
        <datalist id="jobs">
          {data.designations.map((d) => (
            <option key={d.code} value={d.code}>
              {d.name} · {d.grade} · {t("Level")} {d.level}
            </option>
          ))}
        </datalist>
        <small>
          {!code
            ? t(
                "No designation: work and access are given by designation later.",
              )
            : d
              ? d.name + " · " + t("Level") + " " + d.level
              : t("Select a matching code")}
        </small>
      </label>
      {person && code !== person.designationId && (
        <label>
          {t("Reason")}
          <input name="reason" maxLength={200} required />
        </label>
      )}
      <label>
        {t("Grade")}
        <input readOnly value={d?.grade || ""} />
      </label>
      <label>
        {t("Project")}
        <select
          name="projectId"
          disabled={!!person}
          value={project}
          onChange={(e) => choose(e.target.value)}
        >
          {data.projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Joining date")}
        <input
          name="joined"
          type="date"
          value={joined}
          onChange={(e) => join(e.target.value)}
        />
      </label>
      {joining && <PayFields {...{ pay, components, t, joined }} />}
      <div className="chips">
        {joining && (
          <button
            className="primary"
            value="submit"
            disabled={busy || !d || !joined || !payReady(pay, components)}
          >
            {t("Submit for approval")}
          </button>
        )}
        <button
          className={joining ? "" : "primary"}
          value="save"
          disabled={
            busy ||
            (!!code && !d) ||
            (data.designationRequired && !code && !person)
          }
        >
          {t(
            !person ? "Save employee" : joining ? "Save draft" : "Save changes",
          )}
        </button>
        <button
          type="button"
          onClick={() => (cancel ? cancel(false) : go(hr[3].path))}
        >
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
export function ProofSheet({ target, close, actor, t, language, refresh }) {
  const { person, type } = target;
  const [image, set] = useState(null),
    [busy, setBusy] = useState(false),
    [failed, fail] = useState(false);
  const [bankLast4, last] = useState("");
  const [validTo, expiry] = useState("");
  const context = {
    projectId: person.project,
    entityType: "hr_employee",
    entityId: person.recordId,
    purpose: "ID_PROOF",
  };
  const receive = (attachment) =>
    set({ ...attachment, key: crypto.randomUUID() });
  async function add() {
    setBusy(true);
    try {
      const result = await uploadFile(
        actor,
        { ...image, validTo, bankLast4 },
        type,
        "",
        image.key,
      );
      if (!result.queued) refresh();
      close(result.queued);
    } catch {
      fail(true);
      setBusy(false);
    }
  }
  return (
    <Overlay title={t("Scan · Photo")} close={() => close(false)} t={t}>
      <h2>
        {person.name} · {t(type === "BANK_PROOF" ? "Bank account" : type)}
      </h2>
      <p>{t("Use a sample image only.")}</p>
      {type === "BANK_PROOF" ? (
        <label>
          {t("Last four digits")}
          <input
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={bankLast4}
            onChange={(e) => last(e.target.value.replace(/\D/g, ""))}
          />
        </label>
      ) : (
        <label>
          {t("Expiry date")}
          <input
            type="date"
            value={validTo}
            onChange={(e) => expiry(e.target.value)}
          />
        </label>
      )}
      <PhotoPicker
        label={t("Take photo")}
        {...{ receive, context, language }}
      />
      <PhotoPicker
        gallery
        label={t("From gallery")}
        {...{ receive, context, language }}
      />
      {image?.photo && (
        <img className="thumb" src={image.photo} alt={t("Document preview")} />
      )}
      {failed && <p role="alert">{t("Upload failed")}</p>}
      <button
        disabled={
          busy ||
          (bankLast4.length > 0 && bankLast4.length !== 4) ||
          !image ||
          !image.file.type.startsWith("image/")
        }
        onClick={add}
        className="primary"
      >
        {t(failed ? "Try again" : "Add document")}
      </button>
    </Overlay>
  );
}
export function Employees(props) {
  const { data, page, t, go, groups, refresh } = props;
  const [target, open] = useState(null),
    [queued, queue] = useState(false),
    [edit, setEdit] = useState(false);
  const person = data.person;
  const project = (p) => data.projects.find((r) => r.code === p.project)?.name;
  const [checklist, showChecklist] = useState(null);
  const Editor = page === 39 ? WorkerForm : EmployeeForm;
  if (edit)
    return (
      <Editor
        {...props}
        person={person}
        cancel={(saved) => {
          setEdit(false);
          if (saved) refresh();
        }}
      />
    );
  return (
    <>
      {page === 4 || page === 39 ? (
        <div className="panel padBox employeeReview">
          <div className="heading">
            <h2>{person.name}</h2>
            {(page === 39
              ? data.editable.includes(person.project)
              : person.canEdit) && (
              <button onClick={() => setEdit(true)}>{t("Edit")}</button>
            )}
          </div>
          <p>
            {person.id} · {project(person)}
          </p>
          {props.route?.tab === "bank" && (
            <section className="stack bankSection">
              <h2>{t("Bank account")}</h2>
              <div>{t(person.docs["Bank account"])}</div>
              {person.canAddBank &&
                person.docs["Bank account"] === "Missing" && (
                  <button onClick={() => open({ person, type: "BANK_PROOF" })}>
                    {t("Photo of passbook")}
                  </button>
                )}
            </section>
          )}
          <dl className="facts staffFacts">
            {[
              ["Designation / trade", t(person.job)],
              ...(page === 39
                ? person.gang
                  ? [["Contractor", person.gang]]
                  : []
                : [
                    ["Grade", person.grade],
                    ["Level", person.level],
                  ]),
              ["Category", t(person.kind)],
              ["Joined", person.joined],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{value || t("Not set")}</dd>
              </div>
            ))}
          </dl>
          {page === 4 && (
            <StaffPay
              {...{ person, t, refresh }}
              components={data.components || []}
              language={props.language}
              busy={props.busy}
              save={props.save}
            />
          )}
          {!!person.history?.length && (
            <DeskSection title={t("Designation history")} icon={SectionHistory} initial={false} count={person.history.length}>
              {person.history.map((h, i) => (
                <p key={i}>
                  {h.designation} · {h.grade} · {t("Level")} {h.level}
                  <br />
                  {h.fromDate} – {h.toDate || t("Current")} · {h.reason}
                </p>
              ))}
            </DeskSection>
          )}
          <h2>{t("Document checklist")}</h2>
          <Checklist {...{ person, open, t }} />
          {data.attachments.map((a) => (
            <details key={a.id}>
              <summary>
                {t(a.kind === "BANK_PROOF" ? "Bank account" : a.kind)} ·{" "}
                {t(
                  a.state === "VERIFIED"
                    ? "Verified"
                    : a.state === "REJECTED"
                      ? "Rejected"
                      : "Pending verification",
                )}
              </summary>
              {a.validTo && (
                <p>
                  {t("Expiry date")} · {a.validTo}
                </p>
              )}
              {a.canVerify && (
                <div className="chips">
                  {["VERIFIED", "REJECTED"].map((state) => (
                    <button
                      key={state}
                      disabled={props.busy}
                      onClick={() =>
                        props.save(
                          "employees/" +
                            person.id +
                            "/documents/" +
                            a.docId +
                            "/verify",
                          "POST",
                          { projectId: person.project, state },
                          refresh,
                        )
                      }
                    >
                      {t(state === "VERIFIED" ? "Verify" : "Reject")}
                    </button>
                  ))}
                </div>
              )}
              <img
                className="thumb"
                src={a.previewUrl}
                alt={t(a.kind === "BANK_PROOF" ? "Bank account" : a.kind)}
              />
            </details>
          ))}
          {data.alerts.map((a) => (
            <p key={a.what}>
              {a.what} · {t("Expiry date")} · {a.date}
            </p>
          ))}
          <button onClick={() => go(hr[page === 39 ? 37 : 3].path)}>
            {t("Back to register")}
          </button>
        </div>
      ) : (
        <>
          <p className="muted">
            {data.total
              ? data.total.toLocaleString("en-IN") + " " + t("people")
              : t("No matching people")}
          </p>
          {Array.from(groups, ([label, items]) => (
            <section key={label}>
              {label && <h2>{t(label)}</h2>}
              <div className="peopleGrid directoryRows panel">
                {items.map((p) => {
                  const documents = marks(p);
                  const attached = documents.filter(
                    ({ state }) => state !== "Missing",
                  ).length;
                  const count = attached + "/" + documents.length;
                  const initials = p.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => Array.from(word)[0])
                    .join("");
                  return (
                    <article key={p.recordId}>
                      <button
                        className="workRow"
                        onClick={() =>
                          go(
                            hr[p.kind === "Staff" ? 4 : 39].path,
                            "All",
                            p.id,
                            p.project,
                          )
                        }
                      >
                        <em className="staffAvatar" aria-hidden="true">
                          {initials}
                        </em>
                        <span className="personName">
                          <b>
                            {p.name}{" "}
                            {!p.name.includes(p.id) && <small>{p.id}</small>}
                          </b>
                          <small>
                            {t(p.job)} {p.grade} · {p.project}
                          </small>
                          {p.approval && (
                            <StaffStatus approval={p.approval} t={t} />
                          )}
                        </span>
                      </button>
                      <button
                        className="proofCount"
                        aria-label={
                          p.name + " · " + t("Documents") + " " + count
                        }
                        aria-haspopup="dialog"
                        onClick={() => showChecklist(p)}
                      >
                        <Files size={15} aria-hidden="true" />
                        <span className="nonphone">{t("Documents")}</span>
                        {count}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
      {checklist && (
        <Overlay title={t("Documents")} t={t} close={() => showChecklist(null)}>
          <div className="stack">
            <strong>
              {checklist.name} · {checklist.id}
            </strong>
            <span>
              {project(checklist)} · {t(checklist.kind)} {checklist.gang}
            </span>
            <Checklist
              person={checklist}
              t={t}
              open={(next) => {
                showChecklist(null);
                open(next);
              }}
            />
          </div>
        </Overlay>
      )}
      {queued && <p role="status">{t("Queued for upload")}</p>}
      {target && (
        <ProofSheet
          {...props}
          target={target}
          close={(pending) => {
            open(null);
            queue(pending);
          }}
        />
      )}
    </>
  );
}
