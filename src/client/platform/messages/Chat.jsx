import { say } from "../../../shared/words/say.js";
// Original demo messages and user-entered names are shown as written.
const sample = {
 sender:"Suresh K",
 stamp:"10:42 · 17.43 N, 78.39 E",
 arrival:"Cement truck from Ultra RMC is at the gate.",
 reply:"Checked. Please add the invoice photo too, then I will approve.",
 upload:"Uploading the invoice now.",
};
import { usePhotoQueue } from "../workdesk/RecordFiles";
import { sendPhoto, sendScan } from "./media";
import { Thread, useThread } from "./Thread";
import { chatText } from "./labels";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  MessageSquare,
  Mic,
  Send,
  ScanLine,
  Truck,
  Check,
  Square,
} from "lucide-react";
import { PhotoPicker, CodeScanner } from "../workdesk/ScanPhotoSheet";
function Voice({ send, t }) {
  const recorder = useRef(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      const media = recorder.current;
      if (media) {
        media.ondataavailable = null;
        media.stream.getTracks().forEach((track) => track.stop());
      }
    },
    [],
  );
  async function toggle() {
    if (active) {
      recorder.current.stop();
      recorder.current.stream.getTracks().forEach((track) => track.stop());
      setActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      recorder.current = media;
      media.ondataavailable = (event) => {
        const reader = new FileReader();
        reader.onload = () => send({ voice: reader.result });
        reader.readAsDataURL(event.data);
      };
      media.start();
      setActive(true);
      setError("");
    } catch {
      setError("Allow microphone access in browser settings.");
    }
  }
  return (
    <>
      <button
        aria-label={t(active ? "Send recording" : "Voice message")}
        onClick={toggle}
      >
        {active ? <Square /> : <Mic />}
      </button>
      {error && <span role="alert">{t(error)}</span>}
    </>
  );
}
export function Chat({
  messages,
  send,
  rows,
  go,
  project,
  projectName,
  actor,
  follow,
}) {
  const t = chatText(actor?.language);
  const readable =
    actor?.flags.includes("ff.core.files") &&
    actor.permissions.includes("core.file.view") &&
    project;
  const writable =
    !actor || (readable && actor.permissions.includes("core.file.attach"));
  const data = useThread(readable);
  const queue = usePhotoQueue(readable ? actor : null, project).filter(
    (item) => item.kind === "CHAT",
  );
  const [error, setError] = useState("");
  const latest = data?.messages?.at(-1)?.id;
  function capture(image) {
    if (!actor) return send(image);
    setError("");
    sendPhoto(actor, project, image).catch(() => setError("Unable to send"));
  }
  async function resolve(code) {
    if (actor) {
      await sendScan(actor, project, code);
      window.dispatchEvent(new Event("cls-files-synced"));
    } else send({ code });
    setScan(false);
  }

  const [text, setText] = useState("");
  const [scan, setScan] = useState(false);
  const end = useRef(null);
  useEffect(() => {
    end.current.scrollIntoView({ block: "nearest" });
  }, [messages.length, scan, latest, queue.length]);
  function post() {
    if (text.trim()) {
      send({ text });
      setText("");
    }
  }
  return (
    <div className="conversation">
      <header className="chatTitle heading pageHeader">
        <button
          className="pageBack"
          aria-label={t("Back")}
          onClick={() => go("/home")}
        >
          <ArrowLeft />
        </button>
        <span className="iconTile">
          <MessageSquare />
        </span>
        <div className="pageTitle">
          {actor ? (
            <>
              <h2>
                {projectName} · {t("Project team")}
              </h2>
              {data?.covering?.map((r, i) => (
                <small key={i}>
                  {r.name} ·{" "}
                  {t("Covered by")}{" "}
                  {r.substitute} · {r.end_on}
                </small>
              ))}
              {data?.members && (
                <span className="muted">
                  {data.members.length} {t("people")} ·{" "}
                  {data.members.slice(0, 2).join(", ")}
                  {data.members.length > 2
                    ? " +" + (data.members.length - 2)
                    : ""}
                </span>
              )}
            </>
          ) : (
            <>
              <h2>
                {project === "NH44-B" ? "NH-44" : "Lakeview"} · {t("Stores team")}
              </h2>
              <span className="muted">
                {say(actor?.language,"{count} people · {names} and {more} more",{count:8,names:"Suresh K, Anitha R",more:6})}
              </span>
            </>
          )}
        </div>
      </header>
      <div className="thread">
        {!actor && (
          <>
            <div className="muted">{t("Today")}</div>
            <div className="bubble">
              <b>{sample.sender}</b>{sample.arrival}
            </div>
            <div className="bubble">
              <b>{sample.sender}</b>
              <div className="truck">
                <Truck size={52} />
              </div>
              <div className="stamp">{sample.stamp}</div>
              <button
                className="status Done"
                onClick={() => go("/record", "All", "GRN-0233")}
              >
                <Check size={16} /> {say(actor?.language,"Added to {number}",{number:"GRN-0233"})}
              </button>
              {t("Challan and truck photo")}
            </div>
            <div className="bubble mine">
              {sample.reply}
            </div>
            <div className="bubble">
              <b>{sample.sender}</b>{sample.upload}
            </div>
          </>
        )}
        {messages.map((message, i) => (
          <div className="bubble mine" key={i}>
            {message.photo && (
              <>
                <img src={message.photo} alt="Site photo" />
                <div className="stamp">{message.stamp}</div>
              </>
            )}
            {message.voice && <audio controls src={message.voice} />}
            {message.text}
            {message.code && (
              <button onClick={() => go("/record", "All", message.code)}>
                {message.code} ·{" "}
                {rows.find((row) => row.id === message.code)?.title ||
                  "Unknown record"}
              </button>
            )}
            <div className="muted">
              {message.pending
                ? "Waiting to send"
                : actor
                  ? t("Local only")
                  : "Demo · Local only"}
            </div>
          </div>
        ))}
        {actor && (
          <Thread {...{ data, queue, follow, t }} language={actor.language} />
        )}
        {error && <p role="alert">{t(error)}</p>}
        {scan && <CodeScanner t={t} receive={resolve} />}
        <div ref={end} />
      </div>
      <div className="composer">
        {writable && (
          <>
            <PhotoPicker
              label={t("Take photo")}
              language={actor?.language}
              receive={capture}
            />
            <button aria-label={t("Scan code")} onClick={() => setScan(!scan)}>
              <ScanLine />
            </button>
          </>
        )}
        <textarea
          aria-label={t("Message")}
          placeholder={t("Message")}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              post();
            }
          }}
        />
        {text.trim() ? (
          <button aria-label={t("Send")} onClick={post}>
            <Send />
          </button>
        ) : (
          <Voice t={t} send={send} />
        )}
      </div>
    </div>
  );
}
