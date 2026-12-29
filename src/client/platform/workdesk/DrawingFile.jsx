import { useEffect, useState } from "react";
import { FileText, Smartphone } from "lucide-react";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { say } from "../../../shared/words/say";
import { api } from "../api/client";
import { keepDrawing, keptDrawing } from "../device/drawingShelf";
import { Overlay } from "../shell/ShellParts";
import { usePhone } from "./PageHeader";
import "./drawingRefs.css";
const meanings = {
  Open: "Open|button",
  Loading: "Loading|page",
  Record: "Record|noun",
  Used: "Used|drawing",
  Refused: "Refused|drawing",
};
// The words of the drawing parts, the same in every module that uses them.
export const drawingText =
  (language) =>
  (key, values = {}) =>
    say(language, meanings[key] ?? key, values);
// What became of a revision, in words: "Superseded by Rev C on 2 Dec 2026".
export const supersededWords = (x, t) =>
  x.supersededAt || x.statusWord === "Superseded"
    ? t("Superseded by Rev {revision} on {date}", {
        revision: x.supersededBy ?? x.inForce ?? "—",
        date: fullDate(x.supersededAt),
      })
    : null;
// One revision as it stands: the server's answer, or without signal the copy
// that this phone kept.
export function useDrawing(actor, revisionId) {
  const [found, set] = useState({
    drawing: null,
    kept: null,
    offline: false,
    missing: false,
  });
  useEffect(() => {
    let active = true;
    const show = (x) =>
      active &&
      set({ drawing: null, kept: null, offline: false, missing: false, ...x });
    const read = async () => {
      try {
        if (!navigator.onLine) throw Error("offline");
        const [drawing] = await api("engg/drawing-refs/state", {
          query: { revisions: revisionId },
        });
        show(drawing ? { drawing } : { missing: true });
        if (!drawing?.fileUrl) return;
        const res = await fetch(drawing.fileUrl, { credentials: "same-origin" });
        if (res.ok) await keepDrawing(actor, drawing, await res.blob());
      } catch (e) {
        if (e.status) return show({ missing: true });
        const kept = await keptDrawing(actor, revisionId).catch(() => null);
        show({ drawing: kept, kept, offline: true });
      }
    };
    read();
    window.addEventListener("online", read);
    return () => {
      active = false;
      window.removeEventListener("online", read);
    };
  }, [actor, revisionId]);
  return found;
}
// The drawing itself: number, revision, what became of it, and its file.
export function DrawingFile({ actor, revisionId }) {
  const t = drawingText(actor.language),
    wide = !usePhone(),
    { drawing: d, kept, offline, missing } = useDrawing(actor, revisionId),
    [copy, open] = useState("");
  useEffect(() => {
    if (!kept?.file) return;
    const url = URL.createObjectURL(kept.file);
    open(url);
    return () => URL.revokeObjectURL(url);
  }, [kept]);
  if (!d)
    return (
      <p role="status">
        {t(
          offline
            ? "This drawing is not on this phone. Open it once with signal."
            : missing
              ? "This drawing is not open to you, or it is not in the register."
              : "Loading",
        )}
      </p>
    );
  const old = supersededWords(d, t),
    file = offline ? copy : d.fileUrl;
  return (
    <div className="drawFile">
      <div className="drawHead">
        <span>
          <b>
            {d.drawingNo} · {"Rev " + d.revision}
          </b>
          <span>{d.title}</span>
          {d.issuedAt && (
            <small>{t("Issued {date}", { date: fullDate(d.issuedAt) })}</small>
          )}
        </span>
        {!old && <span className="drawState">{t(d.statusWord)}</span>}
      </div>
      {old && (
        <p className="drawOld" role="note">
          {old}
        </p>
      )}
      {offline && (
        <p className="drawNote">
          <Smartphone size={15} aria-hidden="true" />{" "}
          {t("Kept on this phone. Checked {time}", {
            time: longDateTime(kept.checkedAt),
          })}
        </p>
      )}
      {file ? (
        <>
          {wide && !offline && (
            <iframe
              className="drawPaper"
              title={d.drawingNo + " Rev " + d.revision}
              src={file}
            />
          )}
          <a className="drawLink" href={file} target="_blank" rel="noreferrer">
            <FileText size={16} aria-hidden="true" />
            {t("Open the file")}
          </a>
        </>
      ) : (
        <p className="drawNote">{t("This revision has no file")}</p>
      )}
    </div>
  );
}
// The title of a pop-up is in the language of the person already.
export const spoken = (actor) => (key) =>
  key === "Close" ? say(actor.language, key) : key;
export function DrawingViewer({ actor, drawing, close }) {
  return (
    <Overlay
      title={drawing.drawingNo + " Rev " + drawing.revision}
      close={close}
      t={spoken(actor)}
    >
      <DrawingFile actor={actor} revisionId={drawing.revisionId} />
    </Overlay>
  );
}
