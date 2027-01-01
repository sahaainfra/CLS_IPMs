import { useState } from "react";
import { passes, priorities, responses } from "../../../shared/engg";
import { directions, parties, purposes } from "../../../shared/enggMovement";
import { todayIST } from "../../../shared/today";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { Attachments, sendAttachments } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import { rev } from "./drawingParts";
// The forms of a transmittal: the letter, an answer, more copies, and a reason.
export const formValues = (form) => Object.fromEntries(new FormData(form));
export function Form({ heading, close, t, send, busy, error, actions, children }) {
  return (
    <Overlay title={heading} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          const { submitter } = /** @type {SubmitEvent} */ (e.nativeEvent);
          if (!busy) send(formValues(e.currentTarget), submitter?.getAttribute("value"));
        }}
      >
        {children}
        {error}
        <div className={"enggActs" + (actions.length > 1 ? " three" : "")}>
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          {actions.map(([value, word], n) => (
            <button
              key={value}
              value={value}
              className={n === actions.length - 1 ? "primary" : undefined}
              disabled={busy}
            >
              {t(word)}
            </button>
          ))}
        </div>
      </form>
    </Overlay>
  );
}
// Files go up first. What failed there is said in the form.
export function useUpload(actor, t) {
  const [uploading, lock] = useState(false),
    [failed, fail] = useState("");
  return {
    uploading,
    failed: failed && <p role="alert">{t(failed)}</p>,
    async upload(list) {
      lock(true);
      fail("");
      try {
        return await sendAttachments(actor, list);
      } catch {
        fail("The file could not be sent. Try again");
        return null;
      } finally {
        lock(false);
      }
    },
  };
}
const toggle = (list, id) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
// ---------- the letter ----------
export function LetterForm({ actor, t, dates, projects, project, letter = null, close, done }) {
  const [chosen, choose] = useState(
      projects.some((p) => p.code === project) || letter
        ? (letter?.projectId ?? project)
        : projects[0]?.code,
    ),
    { data, error } = useServerData(true, "engg/transmittals/choices", chosen),
    title = letter ? "Change the transmittal" : "New transmittal";
  if (!data)
    return (
      <Overlay title={title} close={close} t={t}>
        <p role={error ? "alert" : "status"}>{t(error?.message || "Loading")}</p>
      </Overlay>
    );
  return (
    <Letter
      key={chosen}
      {...{ title, actor, t, dates, projects, chosen, choose, letter, close, done }}
      c={data}
    />
  );
}
function Letter({ title, t, dates, c, projects, chosen, choose, letter, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [direction, turn] = useState(letter?.direction ?? "OUT"),
    [purpose, aim] = useState(letter?.purpose ?? "APPROVAL"),
    [kind, address] = useState(letter?.partyKind ?? "CLIENT"),
    [picked, pick] = useState(letter?.items.map((x) => x.revisionId) ?? []),
    [holders, hold] = useState(letter?.named ?? []),
    [priority, rank] = useState(letter ? (letter.priority ?? "") : "MEDIUM"),
    [failed, fail] = useState(""),
    out = direction === "OUT",
    approval = purpose === "APPROVAL",
    // What this kind of letter can carry.
    offered = c.drawings.filter((x) => !(out && approval && x.released) || picked.includes(x.id)),
    unreleased =
      out &&
      purpose === "CONSTRUCTION" &&
      c.drawings.some((x) => picked.includes(x.id) && !x.released),
    firms = c.partners.filter(
      (p) => p.kind === (kind === "CONSULTANT" ? "Consultant" : "Subcontractor"),
    ),
    named = kind === "CLIENT" || kind === "SITE";
  function save(f, button) {
    if (!picked.length) return fail("Add a drawing");
    fail("");
    const body = {
      projectId: chosen,
      direction,
      purpose,
      partyKind: kind,
      ...(named ? { partyName: f.partyName } : { partnerId: f.partnerId }),
      contact: f.contact,
      subject: f.subject,
      revisionIds: picked,
      ...(out
        ? {
            priority: priority || undefined,
            dueOn: f.dueOn || undefined,
            copies: approval ? [] : holders,
            ...(button === "send" && (unreleased ? { onRelease: true } : { send: true })),
          }
        : { on: f.on }),
    };
    send(
      "transmittals" + (letter ? "/" + letter.id : ""),
      letter ? "PUT" : "POST",
      body,
      done,
    );
  }
  const select = (label, value, change, list, more = {}) => (
    <label>
      {t(label)}
      <select value={value} onChange={(e) => change(e.target.value)} {...more}>
        {Object.entries(list).map(([k, word]) => (
          <option key={k} value={k}>
            {t(word)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <Form
      {...{ close, t, busy }}
      heading={title}
      error={error || (failed && <p role="alert">{t(failed)}</p>)}
      send={save}
      actions={
        out
          ? [
              ["save", "Save draft"],
              [
                "send",
                unreleased ? "Send on release" : approval ? "Send for approval" : "Send",
              ],
            ]
          : [["save", "Save"]]
      }
    >
      {projects.length > 1 && (
        <label>
          {t("Project")}
          <select value={chosen} onChange={(e) => choose(e.target.value)}>
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="enggPairs">
        {!letter && select("Direction", direction, turn, directions)}
        {select("Purpose", purpose, aim, purposes)}
        {select(out ? "To" : "From", kind, address, parties)}
        {named ? (
          <label key={kind}>
            {t("Name")}
            <input
              name="partyName"
              required
              maxLength={200}
              defaultValue={
                letter?.partyKind === kind
                  ? letter.party
                  : kind === "CLIENT"
                    ? c.client
                    : c.site
              }
            />
          </label>
        ) : (
          <label key={kind}>
            {t("Name")}
            <select name="partnerId" required defaultValue={letter?.partnerId ?? ""}>
              <option value="">{t("Choose")}</option>
              {firms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label>
        {t("Subject")}
        <input name="subject" required maxLength={200} defaultValue={letter?.subject} />
      </label>
      <Choice
        title={t("Drawings")}
        search={t("Search number or title")}
        t={t}
        rows={offered.map((x) => ({
          id: x.id,
          name: x.number + " " + rev(x.revision),
          more: x.title + " · " + t(x.word),
        }))}
        picked={picked}
        change={(id) => pick((list) => toggle(list, id))}
      />
      {unreleased && (
        <p role="note">
          {t("This letter goes out by itself when its drawings are released.")}
        </p>
      )}
      <div className="enggPairs">
        <label>
          {t("Contact")}
          <input name="contact" maxLength={200} defaultValue={letter?.contact ?? ""} />
        </label>
        {!out && (
          <label>
            {t("Received on")}
            <input
              type="date"
              name="on"
              required
              max={todayIST()}
              defaultValue={todayIST()}
            />
          </label>
        )}
        {out && approval && (
          <>
            <label>
              {t("Priority")}
              <select value={priority} onChange={(e) => rank(e.target.value)}>
                {letter && !letter.priority && <option value="">{t("No priority")}</option>}
                {Object.entries(priorities).map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Answer needed by")}
              <input type="date" name="dueOn" defaultValue={letter?.dueOn ?? ""} />
              {priority && (
                <small>
                  {t("Left empty: {count} days after it is sent", {
                    count: c.days[priority],
                  })}
                </small>
              )}
            </label>
          </>
        )}
      </div>
      {out && !approval && <HolderChoice {...{ c, holders, hold, t }} />}
    </Form>
  );
}
// A list to tick. A long one shows its first rows and has a search.
const choiceRows = 5;
function Choice({ title, search, rows, picked, change, t, children = null }) {
  const [q, ask] = useState(""),
    text = q.trim().toLowerCase(),
    found = rows.filter((x) => (x.name + " " + x.more).toLowerCase().includes(text)),
    // What is ticked always shows, then the first ones that match.
    ticked = rows.filter((x) => picked.includes(x.id)),
    open = found.filter((x) => !picked.includes(x.id)),
    shown = [...ticked, ...open.slice(0, choiceRows)],
    left = open.length - choiceRows;
  return (
    <fieldset className="moveChoice">
      <legend>
        {title} · {t("chosen")} {picked.length}
      </legend>
      {rows.length > choiceRows && (
        <input
          type="search"
          value={q}
          aria-label={search}
          placeholder={search}
          onChange={(e) => ask(e.target.value)}
        />
      )}
      <div className="moveTicks">
        {shown.map((x) => (
          <label key={x.id}>
            <input
              type="checkbox"
              checked={picked.includes(x.id)}
              onChange={() => change(x.id)}
            />
            <span>
              <b>{x.name}</b>
              <small>{x.more}</small>
            </span>
          </label>
        ))}
        {!shown.length && <p>{t("Nothing found")}</p>}
      </div>
      {left > 0 && <small>{t("{count} more. Search to find them.", { count: left })}</small>}
      {children}
    </fieldset>
  );
}
// Who gets a controlled copy: people of the site and subcontractors.
function HolderChoice({ c, holders, hold, t }) {
  const people = c.people.map((p) => ({ id: p.id, name: p.name, more: p.designation, personId: p.id })),
    firms = c.partners
      .filter((p) => p.kind === "Subcontractor")
      .map((p) => ({ id: p.id, name: p.name, more: t("Subcontractor"), partnerId: p.id })),
    rows = [...people, ...firms],
    idOf = (h) => h.personId ?? h.partnerId ?? h.name;
  return (
    <Choice
      title={t("Copies to")}
      search={t("Search name")}
      t={t}
      rows={rows}
      picked={holders.map(idOf)}
      change={(id) => {
        const { personId, partnerId, name } = rows.find((x) => x.id === id);
        hold((list) =>
          list.some((h) => idOf(h) === id)
            ? list.filter((h) => idOf(h) !== id)
            : [...list, { personId, partnerId, name, place: "" }],
        );
      }}
    >
      {holders.length > 0 && (
        <div className="enggPairs">
          {holders.map((h) => (
            <label key={idOf(h)}>
              {t("Place of the copy of {name}", { name: h.name })}
              <input
                value={h.place ?? ""}
                maxLength={200}
                onChange={(e) =>
                  hold((list) =>
                    list.map((x) => (x === h ? { ...x, place: e.target.value } : x)),
                  )
                }
              />
            </label>
          ))}
        </div>
      )}
    </Choice>
  );
}
export function CopiesForm({ d, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [holders, hold] = useState([]),
    { data, error: missing } = useServerData(
      true,
      "engg/transmittals/choices",
      d.projectId,
    );
  return (
    <Form
      heading="Add copies"
      {...{ close, t, error }}
      busy={busy || !holders.length}
      actions={[["save", "Send copies"]]}
      send={() => send("transmittals/" + d.id + "/copies", "POST", { copies: holders }, done)}
    >
      {data ? (
        <HolderChoice c={data} {...{ holders, hold, t }} />
      ) : (
        <p role={missing ? "alert" : "status"}>{t(missing?.message || "Loading")}</p>
      )}
    </Form>
  );
}
// ---------- the answer ----------
export function AnswerForm({ d, actor, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    { uploading, failed, upload } = useUpload(actor, t),
    open = d.items.filter((x) => !x.code && x.word !== "Superseded"),
    [code, choose] = useState("A"),
    [files, attach] = useState([]);
  return (
    <Form
      heading="Record answer"
      {...{ close, t }}
      busy={busy || uploading}
      error={failed || error}
      actions={[["save", "Save"]]}
      send={async (f) => {
        const ids = await upload(files);
        if (ids)
          await send(
            "transmittals/" + d.id + "/responses",
            "POST",
            {
              revisionId: f.revisionId,
              code,
              on: f.on,
              by: f.by,
              note: f.note,
              fileId: ids[0],
            },
            done,
          );
      }}
    >
      <label>
        {t("Drawing")}
        <select name="revisionId">
          {open.map((x) => (
            <option key={x.revisionId} value={x.revisionId}>
              {x.number} {rev(x.revision)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="dspCodes">
        <legend>{t("Answer")}</legend>
        {Object.entries(responses).map(([k, word]) => (
          <label key={k}>
            <input
              type="radio"
              name="code"
              value={k}
              checked={k === code}
              onChange={() => choose(k)}
            />
            <span>
              {k} · {t(word)}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="enggPairs">
        <label>
          {t("Answered on")}
          <input
            type="date"
            name="on"
            required
            min={d.direction === "OUT" ? d.sentOn : undefined}
            max={d.today}
            defaultValue={d.today}
          />
        </label>
        <label>
          {t("Answered by")}
          <input name="by" maxLength={200} defaultValue={d.direction === "OUT" ? d.party : ""} />
        </label>
      </div>
      <label>
        {t(passes(code) ? "Note" : "Comments")}
        <textarea name="note" rows={3} maxLength={1000} required={!passes(code)} />
      </label>
      <OneFile label="Letter of the answer" {...{ files, attach, d, actor }} />
    </Form>
  );
}
// One paper with a step. A second one takes the place of the first.
export const OneFile = ({ label, files, attach, d, actor }) => (
  <Attachments
    label={label}
    list={files}
    change={(list) => attach(list.slice(-1))}
    projectId={d.projectId}
    language={actor.language}
  />
);
export function ReasonForm({
  heading,
  path,
  t,
  close,
  done,
  least = 5,
  reason = "",
  note = "",
}) {
  const { busy, send, error } = useSend("engg/", t);
  return (
    <Form
      {...{ heading, close, t, busy, error }}
      actions={[["save", "Withdraw"]]}
      send={(f) => send(path, "POST", { reason: f.reason }, done)}
    >
      {note && <p className="enggNote">{note}</p>}
      <label>
        {t("Reason")}
        <textarea
          name="reason"
          rows={3}
          required
          minLength={least}
          maxLength={300}
          defaultValue={reason}
        />
      </label>
    </Form>
  );
}
