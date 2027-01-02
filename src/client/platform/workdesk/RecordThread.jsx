import { useRef, useState } from "react";
import { AtSign, Check, FileText, Mic, Send, X } from "lucide-react";
import { longDateTime } from "../../../shared/longDate";
import { say } from "../../../shared/words/say";
import { api } from "../api/client";
import { ownerKey } from "../device/syncQueue";
import { sendFile } from "../files/upload";
import { PhotoField } from "../forms/capture";
import { voiceFile } from "../../modules/updates/Voice";
import { useServerData } from "../shell/useNavigation";
import "./recordThread.css";
// What people write on a record itself, and what happened to it. A module makes
// its records known on the server with registerCommentRecord (ui/comments.js).
const words =
  (language) =>
  (key, values = {}) =>
    say(language, key, values);
const where = (channel, t) =>
  channel && t(channel === "PHONE" ? "on the phone" : "on the web");
const Said = ({ x, t }) => (
  <small>
    {[x.role, longDateTime(x.madeAt ?? x.at), where(x.channel, t), x.madeAt && t("Without signal")].filter(Boolean).join(" · ")}
  </small>
);
// A note that the phone records, or a sound file.
function Spoken({ t, receive }) {
  const input = useRef(null),
    [failed, fail] = useState(false);
  return (
    <>
      <button type="button" onClick={() => input.current.click()}>
        <Mic aria-hidden="true" />
        <span>{t("Voice note")}</span>
      </button>
      <input
        hidden
        ref={input}
        type="file"
        capture="user"
        accept="audio/*"
        onChange={(e) => {
          const [file] = e.target.files;
          if (!file) return;
          e.target.value = "";
          fail(false);
          voiceFile(file).then(receive, () => fail(true));
        }}
      />
      {failed && <span role="alert">{t("Try again")}</span>}
    </>
  );
}
// Photos and papers that go with a form. They go up when the form is sent.
export function Attachments({
  list,
  change,
  projectId,
  language,
  label = "Add file",
  // A thread takes spoken notes too, a form of a module does not.
  voice = false,
}) {
  const t = words(language);
  return (
    <div className="threadFiles">
      <PhotoField
        gallery
        label={t(label)}
        language={language}
        context={{ projectId, purpose: "OTHER" }}
        receive={(file) => change([...list, { ...file, key: crypto.randomUUID() }])}
      />
      {voice && (
        <Spoken
          t={t}
          receive={(file) =>
            change([
              ...list,
              { file, facts: { projectId, purpose: "VOICE_NOTE" }, key: crypto.randomUUID() },
            ])
          }
        />
      )}
      {list.map((x) => (
        <span key={x.key} className="threadFile">
          <FileText size={15} aria-hidden="true" />
          <span>{x.file.name}</span>
          <button
            type="button"
            aria-label={t("Remove") + " " + x.file.name}
            onClick={() => change(list.filter((y) => y !== x))}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
}
// A file that is up already keeps its key, so a second try sends nothing twice.
export async function sendAttachments(actor, list) {
  const ids = [];
  for (const { key, ...x } of list)
    ids.push((await sendFile({ ...x, key, owner: ownerKey(actor) })).id);
  return ids;
}
export const FileLinks = ({ files }) =>
  files.length > 0 && (
    <span className="threadLinks">
      {files.map((f) => f.voice ? (
        <audio key={f.id} controls preload="none" src={f.url} aria-label={f.name} />
      ) : (
        <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
          {f.picture ? (
            <img src={f.picture} alt={f.name} loading="lazy" />
          ) : (
            <>
              <FileText size={15} aria-hidden="true" />
              {f.name}
            </>
          )}
        </a>
      ))}
    </span>
  );
// The text of a comment. The number of a record that the reader may open is a link.
function Words({ text, links = {} }) {
  return (
    <p>
      {text.split(/\b([A-Z]{2,3}-\d{3,})\b/).map((x, i) =>
        i % 2 && links[x] ? (
          <a key={i} href={"#" + links[x]}>
            {x}
          </a>
        ) : (
          x
        ),
      )}
    </p>
  );
}
/**
 * The comments of one record, with the people who are called and the files.
 * changed: told after a comment, so that the page can read its history again.
 * later: keeps the words on the phone while there is no signal, for a page that can.
 * @param {{actor:any,entityType:string,entityId:string,projectId:string,changed?:()=>void,later?:(text:string)=>any}} props
 */
export function RecordThread({ actor, entityType, entityId, projectId, changed, later }) {
  const t = words(actor.language),
    [version, refresh] = useState(0),
    { data, error } = useServerData(
      true,
      "ui/comments",
      "",
      { entityType, entityId },
      String(version),
      true,
    ),
    again = () => {
      refresh((n) => n + 1);
      changed?.();
    };
  if (!data)
    return (
      <p className="threadNote" role={error ? "alert" : "status"}>
        {t(error?.message || "Loading")}
      </p>
    );
  return (
    <div className="recordThread">
      {data.rows.length ? (
        <ol>
          {data.rows.map((x) => (
            <li key={x.id}>
              <b>{x.by}</b>
              <Said x={x} t={t} />
              <Words text={x.body} links={data.links} />
              <FileLinks files={x.files} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="threadNote">{t("No comments yet")}</p>
      )}
      {data.called && (
        <Called {...{ entityType, entityId, t }} done={() => refresh((n) => n + 1)} />
      )}
      {data.mayWrite && (
        <Write key={version} {...{ actor, entityType, entityId, projectId, later, t }} done={again} />
      )}
    </div>
  );
}
function Called({ entityType, entityId, t, done }) {
  const [failed, fail] = useState("");
  return (
    <p className="threadCalled" role="note">
      <AtSign size={16} aria-hidden="true" />
      <span>{t("You were called to this record")}</span>
      <button
        type="button"
        onClick={() =>
          api("ui/comments/read", {
            method: "POST",
            body: { entityType, entityId },
            key: crypto.randomUUID(),
          }).then(done, (e) => fail(e.message))
        }
      >
        <Check size={16} aria-hidden="true" />
        {t("I have read it")}
      </button>
      {failed && <span role="alert">{t(failed)}</span>}
    </p>
  );
}
function Write({ actor, entityType, entityId, projectId, later, t, done }) {
  const [text, write] = useState(""),
    [asking, ask] = useState(false),
    [called, call] = useState([]),
    [files, attach] = useState([]),
    [busy, lock] = useState(false),
    [failed, fail] = useState(""),
    [key, renew] = useState(() => crypto.randomUUID()),
    // The people are read when the person wants to call one.
    { data: people } = useServerData(asking, "ui/comments/people", "", {
      entityType,
      entityId,
    });
  async function send(e) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    fail("");
    if (later && !navigator.onLine && !files.length) {
      await later(text);
      write("");
      lock(false);
      return;
    }
    try {
      await api("ui/comments", {
        method: "POST",
        key,
        body: {
          entityType,
          entityId,
          body: text,
          // A name that was taken out of the text is not called.
          mentions: called.filter((p) => text.includes("@" + p.name)).map((p) => p.id),
          fileIds: await sendAttachments(actor, files),
        },
      });
      done();
    } catch (error) {
      if (error.status) renew(crypto.randomUUID());
      fail(error.message);
      lock(false);
    }
  }
  return (
    <form className="threadForm" onSubmit={send}>
      <label>
        {t("Comment")}
        <textarea
          rows={2}
          required
          maxLength={2000}
          value={text}
          onFocus={() => ask(true)}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="threadTools">
        <select
          aria-label={t("Call a person")}
          value=""
          onFocus={() => ask(true)}
          onPointerDown={() => ask(true)}
          onChange={(e) => {
            const p = people.find((x) => x.id === e.target.value);
            call((list) => [...list, p]);
            write((s) => (s && !/\s$/.test(s) ? s + " " : s) + "@" + p.name + " ");
          }}
        >
          <option value="" disabled>
            @ {t("Call a person")}
          </option>
          {people?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.designation}
            </option>
          ))}
        </select>
        <Attachments
          voice
          list={files}
          change={attach}
          {...{ projectId, language: actor.language }}
        />
        <button className="primary" disabled={busy}>
          <Send size={16} aria-hidden="true" />
          {t("Send")}
        </button>
      </div>
      {failed && <p role="alert">{t(failed)}</p>}
    </form>
  );
}
// What happened to a record, newest first: who, in which role, when and where.
export function RecordTimeline({ rows, language }) {
  const t = words(language);
  return (
    <ol className="recordTimeline">
      {rows.toReversed().map((x) => (
        <li key={x.id}>
          <b>{t(x.what, x.values)}</b>
          {x.changes?.map((c) => (
            <small key={c.label}>
              {t(c.label)}: {c.from ?? "—"} → {c.to ?? "—"}
            </small>
          ))}
          {x.note && <p>{x.note}</p>}
          <small>
            {[x.by, x.role, longDateTime(x.at), where(x.channel, t)]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </li>
      ))}
    </ol>
  );
}
