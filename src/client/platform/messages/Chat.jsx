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
function Voice({ send }) {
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
        aria-label={active ? "Send recording" : "Voice message"}
        onClick={toggle}
      >
        {active ? <Square /> : <Mic />}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
export function Chat({ messages, send, rows, go, project }) {
  const [text, setText] = useState("");
  const [scan, setScan] = useState(false);
  const end = useRef(null);
  useEffect(() => {
    end.current.scrollIntoView({ block: "nearest" });
  }, [messages, scan]);
  function post() {
    if (text.trim()) {
      send({ text });
      setText("");
    }
  }
  return (
    <div className="conversation">
      <div className="chatTitle">
        <button aria-label="Back" onClick={() => go("/home")}>
          <ArrowLeft />
        </button>
        <span className="iconTile">
          <MessageSquare />
        </span>
        <div>
          <h2>{project === "NH44-B" ? "NH-44" : "Lakeview"} · Stores team</h2>
          <span className="muted">
            8 people · Suresh K, Anitha R and 6 more
          </span>
        </div>
      </div>
      <div className="thread">
        <div className="muted">Today</div>
        <div className="bubble">
          <b>Suresh K</b>Cement truck from Ultra RMC is at the gate.
        </div>
        <div className="bubble">
          <b>Suresh K</b>
          <div className="truck">
            <Truck size={52} />
          </div>
          <div className="stamp">10:42 · 17.43 N, 78.39 E</div>
          <button
            className="status Done"
            onClick={() => go("/record", "All", "GRN-0233")}
          >
            <Check size={16} /> Added to GRN-0233
          </button>
          Challan and truck photo
        </div>
        <div className="bubble mine">
          Checked. Please add the invoice photo too, then I will approve.
        </div>
        <div className="bubble">
          <b>Suresh K</b>Uploading the invoice now.
        </div>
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
              {message.pending ? "Waiting to send" : "Demo · Local only"}
            </div>
          </div>
        ))}
        {scan && (
          <CodeScanner
            receive={(code) => {
              send({ code });
              setScan(false);
            }}
          />
        )}
        <div ref={end} />
      </div>
      <div className="composer">
        <PhotoPicker label="Take photo" receive={send} />
        <button aria-label="Scan code" onClick={() => setScan(!scan)}>
          <ScanLine />
        </button>
        <textarea
          aria-label="Message"
          placeholder="Message"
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
          <button aria-label="Send" onClick={post}>
            <Send />
          </button>
        ) : (
          <Voice send={send} />
        )}
      </div>
    </div>
  );
}
