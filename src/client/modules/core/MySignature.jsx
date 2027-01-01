import { useEffect, useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { signatureText } from "../../../shared/i18n/locales/te/signatures.js";
import { protectionWords } from "../../../shared/signatures.js";
import { fullDate } from "../../../shared/longDate.js";
import "./signature.css";
const WIDE = 900,
  HIGH = 300;
// The inked part of the picture. The server trims and clears it again.
function trimmed(canvas) {
  const { width, height } = canvas,
    { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 60 && data[i] + data[i + 1] + data[i + 2] < 360) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  if (right - left < 20 || bottom - top < 5) return "";
  const out = document.createElement("canvas"),
    pad = 8;
  out.width = right - left + 2 * pad;
  out.height = bottom - top + 2 * pad;
  const c = out.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, out.width, out.height);
  c.drawImage(canvas, pad - left, pad - top);
  return out.toDataURL("image/jpeg", 0.92);
}
export function Pad({ t, change }) {
  const ref = useRef(null),
    last = useRef(null);
  const at = (e) => {
    const box = ref.current.getBoundingClientRect();
    return [
      ((e.clientX - box.left) * WIDE) / box.width,
      ((e.clientY - box.top) * HIGH) / box.height,
    ];
  };
  function move(e) {
    if (!last.current) return;
    const c = ref.current.getContext("2d"),
      point = at(e);
    c.lineWidth = 7;
    c.lineCap = c.lineJoin = "round";
    c.strokeStyle = "#102048";
    c.beginPath();
    c.moveTo(...last.current);
    c.lineTo(...point);
    c.stroke();
    last.current = point;
  }
  function stop() {
    if (!last.current) return;
    last.current = null;
    change(trimmed(ref.current));
  }
  return (
    <>
      <p>{t("Sign in this space with a finger or the mouse.")}</p>
      <canvas
        ref={ref}
        className="signaturePad"
        width={WIDE}
        height={HIGH}
        role="img"
        aria-label={t("Place to sign")}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = at(e);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      />
      <button
        type="button"
        onClick={() => {
          ref.current.getContext("2d").clearRect(0, 0, WIDE, HIGH);
          change("");
        }}
      >
        {t("Clear")}
      </button>
    </>
  );
}
function Upload({ t, change, fail }) {
  async function read(file) {
    change("");
    fail("");
    if (!file) return;
    try {
      const picture = await createImageBitmap(file),
        scale = Math.min(1, 1400 / Math.max(picture.width, picture.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      canvas
        .getContext("2d")
        .drawImage(picture, 0, 0, canvas.width, canvas.height);
      const image = trimmed(canvas);
      if (!image) fail("No signature is seen on the picture");
      change(image);
    } catch {
      fail("Choose a PNG or JPEG picture");
    }
  }
  return (
    <label>
      {t("Take a photo of your signature on plain white paper.")}
      <input
        type="file"
        aria-label={t("Upload a picture")}
        accept="image/png,image/jpeg"
        onChange={(e) => read(e.target.files[0])}
      />
    </label>
  );
}
function Editor({ mine, t, close, saved }) {
  const [kind, choose] = useState("DRAWN"),
    [image, keep] = useState(""),
    [consent, agree] = useState(false),
    [code, write] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  async function save(e) {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      await api("core/signature/mine", {
        method: "POST",
        body: { kind, image, consent, code },
        key: crypto.randomUUID(),
      });
      saved();
    } catch (e) {
      fail(e.message);
      lock(false);
    }
  }
  return (
    <form className="signatureForm" onSubmit={save}>
      <div className="chips" role="group" aria-label={t("Draw or upload")}>
        {Object.entries({ DRAWN: "Draw", UPLOADED: "Upload a picture" }).map(
          ([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={kind === key}
              onClick={() => {
                choose(key);
                keep("");
                fail("");
              }}
            >
              {t(label)}
            </button>
          ),
        )}
      </div>
      {kind === "DRAWN" ? (
        <Pad t={t} change={keep} />
      ) : (
        <Upload t={t} change={keep} fail={fail} />
      )}
      {image && <Box t={t} image={image} />}
      <label className="signatureConsent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => agree(e.target.checked)}
        />
        <span>{t(mine.consent)}</span>
      </label>
      {mine.hasAuthenticator ? (
        <label>
          {t("Authenticator code")}
          <input
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => write(e.target.value)}
          />
        </label>
      ) : (
        <p role="note">{t("Set up your authenticator in Account first")}</p>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <div className="signatureButtons">
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
        <button
          className="primary"
          disabled={busy || !image || !consent || code.length !== 6}
        >
          {t("Save my signature")}
        </button>
      </div>
    </form>
  );
}
// The box of a paper with the signature in it.
const Box = ({ t, image }) => (
  <figure className="signatureBox" aria-label={t("On the paper")}>
    <figcaption>{t("Approved by")}</figcaption>
    <img alt={t("My signature")} src={image} />
    <span>{t("Your name")}</span>
  </figure>
);
function Uses({ path, t, people = false, off = undefined }) {
  const [page, turn] = useState(1),
    { data, error } = useServerData(true, path, "", { page });
  if (error) return <p role="alert">{t(error.message)}</p>;
  if (!data) return <p role="status">{t("Loading")}</p>;
  const last = Math.max(1, Math.ceil(data.total / data.size));
  return (
    <>
      {people && (
        <ul className="signatureUses">
          {data.people.map((p) => (
            <li key={p.id}>
              <span>
                <b>{p.name}</b>
                <small>{fullDate(p.since)}</small>
              </span>
              <button
                type="button"
                aria-label={t("Switch off") + " · " + p.name}
                onClick={() => off(p.id)}
              >
                {t("Switch off")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!data.rows.length && <p>{t("Not used yet")}</p>}
      <ul className="signatureUses">
        {data.rows.map((r) => (
          <li key={r.id}>
            <span>
              <b>{r.number}</b>
              <small>
                {people && r.name + " · "}
                {t(r.box)} · {fullDate(r.at)}
                {r.forName && " · " + t("for") + " " + r.forName}
              </small>
            </span>
            {r.state === "REMOVED" && (
              <small>
                {t("Removed")} · {t(r.reason)}
              </small>
            )}
          </li>
        ))}
      </ul>
      {last > 1 && (
        <div className="signatureButtons">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => turn(page - 1)}
          >
            {t("Previous")}
          </button>
          <span>
            {t("page")} {page} / {last}
          </span>
          <button
            type="button"
            disabled={page === last}
            onClick={() => turn(page + 1)}
          >
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}
export function MySignature({ language }) {
  const t = signatureText(language),
    [attempt, again] = useState(0),
    [editing, edit] = useState(false),
    [asking, ask] = useState(false),
    [seen, see] = useState({ mine: false, all: false }),
    [error, fail] = useState("");
  const { data: mine, error: closed } = useServerData(
    true,
    "core/signature/mine",
    "",
    undefined,
    String(attempt),
    true,
  );
  useEffect(() => fail(""), [attempt]);
  // The part is not switched on for this company, or not for this person.
  if (closed || !mine) return null;
  const reload = () => {
    edit(false);
    ask(false);
    again((n) => n + 1);
  };
  async function send(path, method) {
    try {
      await api(path, { method, body: {}, key: crypto.randomUUID() });
      reload();
    } catch (e) {
      fail(e.message);
    }
  }
  const open = (key) => (e) => {
    const on = e.currentTarget.open;
    see((old) => ({ ...old, [key]: on }));
  };
  return (
    <section
      className="panel stack mySignature"
      id="section-signature"
      data-section="signature"
    >
      <h2>{t("My signature")}</h2>
      {!mine.on && (
        <p>
          {t(
            "The company has not switched on signatures. You can keep yours ready.",
          )}
        </p>
      )}
      {editing ? (
        <Editor mine={mine} t={t} close={() => edit(false)} saved={reload} />
      ) : (
        <>
          {mine.profile ? (
            <>
              <p>
                {t("Your signature is kept")} · {t("since")}{" "}
                {fullDate(mine.profile.since)}
              </p>
              <Box t={t} image={mine.profile.preview} />
            </>
          ) : (
            <p>
              {t("No signature is kept. Your papers print your name only.")}
            </p>
          )}
          {asking ? (
            <>
              <p role="alert">
                {t(
                  "Remove your signature? New papers will print only your name.",
                )}
              </p>
              <div className="signatureButtons">
                <button type="button" onClick={() => ask(false)}>
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => send("core/signature/mine", "DELETE")}
                >
                  {t("Remove")}
                </button>
              </div>
            </>
          ) : (
            <div className="signatureButtons">
              {mine.profile && (
                <button type="button" onClick={() => ask(true)}>
                  {t("Remove")}
                </button>
              )}
              <button
                type="button"
                className={mine.profile ? "" : "primary"}
                onClick={() => edit(true)}
              >
                {t(mine.profile ? "Replace" : "Add your signature")}
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <p>
        <small>{t(protectionWords)}</small>
      </p>
      <details onToggle={open("mine")}>
        <summary>{t("Where my signature was used")}</summary>
        {seen.mine && <Uses path="core/signature/mine/uses" t={t} />}
      </details>
      {mine.canAdmin && (
        <details onToggle={open("all")}>
          <summary>{t("Signatures of the company")}</summary>
          {seen.all && (
            <Uses
              key={attempt}
              path="core/signature/log"
              t={t}
              people
              off={(id) =>
                send(
                  "core/signature/profiles/" + encodeURIComponent(id) + "/off",
                  "POST",
                )
              }
            />
          )}
        </details>
      )}
    </section>
  );
}
