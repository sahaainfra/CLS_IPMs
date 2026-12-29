import { useState } from "react";
import { Plus, X } from "lucide-react";
import { passes, responses } from "../../../shared/engg";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { nameOf, stageNames } from "./submittalParts";
// The forms of a design submittal: a new one, and the next stage of one. Every
// stage asks for its paper: the letter that carries it, or the answer on it.
const root = "design-submittals",
  fresh = "new",
  newTitle = "New design submittal",
  indiaDay = () =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const values = (form) => Object.fromEntries(new FormData(form));
function Acts({ close, busy, word, t, stopped = false }) {
  return (
    <div className="enggActs">
      <button type="button" onClick={close}>
        {t("Close")}
      </button>
      <button className="primary" disabled={busy || stopped}>
        {t(word)}
      </button>
    </div>
  );
}
// The letter that a drawing came with: one that is there, or a new one.
function Incoming({ letters, mayAdd, t, dates }) {
  const [letter, choose] = useState(letters[0]?.id ?? (mayAdd ? fresh : ""));
  if (!letters.length && !mayAdd)
    return (
      <p role="status">
        {t("The Document Controller records the letter of the designer first.")}
      </p>
    );
  return (
    <>
      <label>
        {t("Transmittal")}
        <select
          name="transmittalId"
          value={letter}
          onChange={(e) => choose(e.target.value)}
        >
          {letters.map((x) => (
            <option key={x.id} value={x.id}>
              {x.reference} · {dates(x.sentOn)}
            </option>
          ))}
          {mayAdd && <option value={fresh}>{t("New letter")}</option>}
        </select>
      </label>
      {letter === fresh && (
        <div className="enggPairs">
          <label>
            {t("Received on")}
            <input
              name="letterOn"
              type="date"
              required
              max={indiaDay()}
              defaultValue={indiaDay()}
            />
          </label>
          <label>
            {t("Contact")}
            <input name="contact" maxLength={200} />
          </label>
        </div>
      )}
    </>
  );
}
const incoming = (f) =>
  f.transmittalId === fresh
    ? { letter: { on: f.letterOn, contact: f.contact } }
    : { transmittalId: f.transmittalId };
export function NewSubmittal({ project, t, actor, close, done }) {
  const { data: d, error } = useServerData(
    true,
    "engg/" + root + "/choices",
    project,
  );
  return (
    <Overlay title={newTitle} close={close} t={t}>
      {d ? (
        <NewForm {...{ d, project, t, actor, close, done }} />
      ) : (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading")}
        </p>
      )}
    </Overlay>
  );
}
function NewForm({ d, project, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    all = [...d.revisions, ...d.planned],
    [chosen, choose] = useState(all[0]?.id ?? ""),
    drawing = all.find((x) => x.id === chosen),
    planned = d.planned.includes(drawing),
    // The designer of the drawing, until another one is chosen.
    [other, pick] = useState(""),
    designer = other || drawing?.designerId || "";
  if (!all.length)
    return (
      <div className="enggForm">
        <p role="status">
          {t(
            "Every drawing has its submittal. Add a new revision to the drawing register first.",
          )}
        </p>
      </div>
    );
  return (
    <form
      className="enggForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = values(e.currentTarget),
          dates = {
            FROM_DESIGNER: f.fromDesigner,
            WITH_CLIENT: f.toClient,
            CLIENT_APPROVED: f.approved,
            IFC: f.ifc,
          };
        send(
          root,
          "POST",
          {
            projectId: project,
            [planned ? "deliverableId" : "revisionId"]: chosen,
            designerId: designer,
            proofId: f.proofId || undefined,
            planned: Object.fromEntries(
              Object.entries(dates).filter(([, day]) => day),
            ),
            ...(!planned && incoming(f)),
          },
          done,
        );
      }}
    >
      <label>
        {t("Drawing")}
        <select value={chosen} onChange={(e) => choose(e.target.value)}>
          {[
            ["In the register", d.revisions],
            ["Planned", d.planned],
          ].map(
            ([name, list]) =>
              list.length > 0 && (
                <optgroup key={name} label={t(name)}>
                  {list.map((x) => (
                    <option key={x.id} value={x.id}>
                      {nameOf(x)} · {x.title}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
      <label>
        {t("Designer")}
        <Consultants list={d.consultants} value={designer} change={pick} t={t} />
      </label>
      {d.needsProof && (
        <label>
          {t("Proof consultant")}
          <Consultants
            list={d.consultants.filter((x) => x.id !== designer)}
            name="proofId"
            first={d.proofId}
            t={t}
          />
        </label>
      )}
      {!planned && (
        <Incoming
          key={chosen + designer}
          letters={d.letters.filter(
            (x) => x.revisionId === chosen && x.designerId === designer,
          )}
          mayAdd={d.mayAdd}
          dates={(x) => x}
          t={t}
        />
      )}
      <fieldset>
        <legend>{t("Planned dates")}</legend>
        <div className="enggPairs">
          {planned && (
            <label>
              {t(stageNames.FROM_DESIGNER)}
              <input
                type="date"
                name="fromDesigner"
                defaultValue={drawing.plannedOn ?? ""}
                key={chosen}
              />
            </label>
          )}
          <label>
            {t("To client")}
            <input type="date" name="toClient" />
          </label>
          <label>
            {t(stageNames.CLIENT_APPROVED)}
            <input type="date" name="approved" />
          </label>
          <label>
            {t(stageNames.IFC)}
            <input type="date" name="ifc" />
          </label>
        </div>
      </fieldset>
      {error}
      <Acts {...{ close, busy, t }} word="Save" />
    </form>
  );
}
function Consultants({
  list,
  name = undefined,
  value = undefined,
  first = "",
  change = undefined,
  t,
}) {
  return (
    <select
      name={name}
      required
      {...(change
        ? { value, onChange: (e) => change(e.target.value) }
        : { defaultValue: first ?? "" })}
    >
      <option value="">{t("Choose")}</option>
      {list.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
    </select>
  );
}
// ---------- the next stage ----------
const formTitles = {
  FROM_DESIGNER: "From designer",
  OUR_CHECK: "Our design check",
  PROOF_CHECK: "To the proof consultant",
  VETTED: "Answer of the proof consultant",
  WITH_CLIENT: "To client",
  CLIENT_APPROVED: "Answer of the client",
};
export function StageForm(props) {
  const { d, t, close } = props,
    { next } = d,
    Form = {
      FROM_DESIGNER: Came,
      OUR_CHECK: Answer,
      VETTED: Answer,
      CLIENT_APPROVED: Answer,
      PROOF_CHECK: Goes,
      WITH_CLIENT: Goes,
    }[next.stage];
  return (
    <Overlay title={formTitles[next.stage]} close={close} t={t}>
      <Form {...props} next={next} />
    </Overlay>
  );
}
// Answers to the comments that are still open, one field for each.
function Answers({ comments, t }) {
  if (!comments.length) return null;
  return (
    <fieldset>
      <legend>{t("Answers to the comments")}</legend>
      {comments.map((words, n) => (
        <label key={n}>
          {n + 1}. {words}
          <input name={"answer" + n} maxLength={2000} />
        </label>
      ))}
    </fieldset>
  );
}
const answersOf = (f, comments) => comments.map((_, n) => f["answer" + n] ?? "");
const Note = ({ t }) => (
  <label>
    {t("Note")}
    <textarea name="note" rows={2} maxLength={1000} />
  </label>
);
function Came({ d, next, t, dates, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    ready = next.revisions.filter((x) => x.hasFile),
    [revision, choose] = useState(ready[0]?.id ?? ""),
    chosen = ready.find((x) => x.id === revision);
  if (!chosen)
    return (
      <div className="enggForm">
        <p role="status">
          {t(
            "Add the drawing with its file to the drawing register first.",
          )}
        </p>
      </div>
    );
  return (
    <form
      className="enggForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = values(e.currentTarget);
        send(
          root + "/" + d.id + "/stage",
          "POST",
          {
            stage: next.stage,
            revisionId: revision,
            answers: answersOf(f, next.comments),
            note: f.note,
            ...incoming(f),
          },
          done,
        );
      }}
    >
      <label>
        {t("Revision")}
        <select value={revision} onChange={(e) => choose(e.target.value)}>
          {ready.map((x) => (
            <option key={x.id} value={x.id}>
              {nameOf(x)}
            </option>
          ))}
        </select>
      </label>
      <Incoming
        key={revision}
        letters={chosen.letters}
        mayAdd={next.mayAdd}
        {...{ t, dates }}
      />
      <Answers comments={next.comments} t={t} />
      <Note t={t} />
      {error}
      <Acts
        {...{ close, busy, t }}
        word="Save"
        stopped={!chosen.letters.length && !next.mayAdd}
      />
    </form>
  );
}
// It goes out with a covering letter, which the Design Coordinator approves.
function Goes(props) {
  const { d, next, t, dates, close, done } = props,
    { busy, send, error } = useSend("engg/", t),
    [letter, choose] = useState(next.letters[0]?.id);
  if (!next.letters.length) return <Covering {...props} />;
  return (
    <form
      className="enggForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = values(e.currentTarget);
        send(
          root + "/" + d.id + "/stage",
          "POST",
          {
            stage: next.stage,
            transmittalId: letter,
            answers: answersOf(f, next.comments),
            note: f.note,
          },
          done,
        );
      }}
    >
      <label>
        {t("Transmittal")}
        <select value={letter} onChange={(e) => choose(e.target.value)}>
          {next.letters.map((x) => (
            <option key={x.id} value={x.id}>
              {x.reference} · {dates(x.sentOn)}
            </option>
          ))}
        </select>
      </label>
      <Answers comments={next.comments} t={t} />
      <Note t={t} />
      {error}
      <Acts {...{ close, busy, t }} word="Save" />
    </form>
  );
}
function Covering({ d, next, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    { waiting } = next,
    returned = waiting?.state === "DRAFT";
  if (waiting && !returned)
    return (
      <div className="enggForm">
        <p role="status">
          <b>{waiting.reference}</b>{" "}
          {t(
            "The letter waits for the Design Coordinator. Record this stage when it has gone out.",
          )}
        </p>
        <div className="enggActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
        </div>
      </div>
    );
  if (!next.mayAdd)
    return (
      <div className="enggForm">
        <p role="status">
          {t("The Document Controller makes the covering letter first.")}
        </p>
      </div>
    );
  return (
    <form
      className="enggForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = values(e.currentTarget);
        // The page stays open and shows that the letter waits.
        send(root + "/" + d.id + "/letter", "POST", returned ? {} : f, () =>
          done(null),
        );
      }}
    >
      {returned ? (
        <p role="status">
          <b>{waiting.reference}</b> · {t("The letter came back")}
          {waiting.sentBack && ": " + waiting.sentBack}
        </p>
      ) : (
        <>
          <p>
            {t(
              "First the covering letter. It goes out when the Design Coordinator approves it.",
            )}
          </p>
          {next.needsProof && (
            <label>
              {t("Proof consultant")}
              <Consultants list={next.consultants} name="proofId" t={t} />
            </label>
          )}
          {next.party && (
            <label>
              {t("Letter to")}
              <input
                name="partyName"
                required
                maxLength={200}
                defaultValue={next.party}
              />
            </label>
          )}
          <label>
            {t("Subject")}
            <input
              name="subject"
              required
              maxLength={200}
              defaultValue={next.subject}
            />
          </label>
          <div className="enggPairs">
            <label>
              {t("Contact")}
              <input name="contact" maxLength={200} />
            </label>
            <label>
              {t("Answer needed by")}
              <input
                name="dueOn"
                type="date"
                required
                defaultValue={next.dueOn}
              />
            </label>
          </div>
        </>
      )}
      {error}
      <Acts {...{ close, busy, t }} word="Send for approval" />
    </form>
  );
}
// What our own check, the proof consultant or the client says.
function Answer({ d, next, t, actor, dates, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    ours = next.stage === "OUR_CHECK",
    { given } = next,
    [code, choose] = useState(given?.code ?? "A"),
    [count, more] = useState(0),
    [uploading, upload] = useState(false),
    [failed, fail] = useState(""),
    codes = ours ? { A: "Accept", C: "Return to designer" } : responses,
    returned = !passes(code),
    stamp = next.stage === "VETTED" && !returned;
  async function save(form) {
    const f = values(form),
      { file } = f;
    let fileId;
    fail("");
    if (file instanceof File && file.size) {
      upload(true);
      try {
        ({ id: fileId } = await sendFile({
          file,
          owner: ownerKey(actor),
          key: crypto.randomUUID(),
          facts: { projectId: d.projectId, purpose: "OTHER" },
        }));
      } catch {
        return fail("The file did not go up. Try again.");
      } finally {
        upload(false);
      }
    }
    await send(
      root + "/" + d.id + "/stage",
      "POST",
      {
        stage: next.stage,
        responseCode: code,
        ...(!given && !ours && { on: f.on, by: f.by }),
        note: f.note,
        fileId,
        comments: Array.from({ length: count }, (_, n) => String(f["comment" + n] ?? ""))
          .filter((words) => words.trim())
          .map((text) => ({ text })),
      },
      done,
    );
  }
  return (
    <form
      className="enggForm"
      onSubmit={(e) => {
        e.preventDefault();
        save(e.currentTarget);
      }}
    >
      {!ours && (
        <p>
          {[next.transmittal, next.party].filter(Boolean).join(" · ")}
          {given && (
            <small>
              {" "}
              {t("The answer is on the transmittal already.")}
            </small>
          )}
        </p>
      )}
      <fieldset className="dspCodes">
        <legend>{t("Answer")}</legend>
        {Object.entries(codes).map(([k, word]) => (
          <label key={k}>
            <input
              type="radio"
              name="code"
              value={k}
              checked={k === code}
              disabled={!!given && k !== given.code}
              onChange={() => choose(k)}
            />
            <span>{ours ? t(word) : k + " · " + t(word)}</span>
          </label>
        ))}
      </fieldset>
      {!ours &&
        (given ? (
          <p>
            {dates(given.on)}
            {given.note && " · " + given.note}
          </p>
        ) : (
          <div className="enggPairs">
            <label>
              {t("Answered on")}
              <input
                name="on"
                type="date"
                required
                min={next.since}
                max={indiaDay()}
                defaultValue={indiaDay()}
              />
            </label>
            <label>
              {t("Answered by")}
              <input name="by" maxLength={200} />
            </label>
          </div>
        ))}
      {!ours && !given && (
        <label>
          {t(stamp ? "Stamped drawing" : "Letter of the answer")}
          <input
            name="file"
            type="file"
            accept="application/pdf,image/*"
            required={stamp}
          />
        </label>
      )}
      {Array.from({ length: count }, (_, n) => (
        <label key={n}>
          {t("Comment")} {n + 1}
          <input name={"comment" + n} maxLength={2000} />
        </label>
      ))}
      <div className="dspMore">
        <button type="button" onClick={() => more((n) => n + 1)}>
          <Plus size={16} aria-hidden="true" />
          {t("Add a comment")}
        </button>
        {count > 0 && (
          <button type="button" onClick={() => more((n) => n - 1)}>
            <X size={16} aria-hidden="true" />
            {t("Remove the last")}
          </button>
        )}
      </div>
      <label>
        {t("Note")}
        <textarea
          name="note"
          rows={2}
          maxLength={1000}
          required={returned && !count && !given}
        />
      </label>
      {failed && <p role="alert">{t(failed)}</p>}
      {error}
      <Acts {...{ close, t }} busy={busy || uploading} word="Save" />
    </form>
  );
}
