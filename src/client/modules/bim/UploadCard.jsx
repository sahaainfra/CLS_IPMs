import { CloudUpload } from "lucide-react";
import { useRef } from "react";
import { sizeText } from "../../../shared/bim.js";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Failed } from "./parts";
import { forget, goOn, isRunning, upload, finishStored } from "./uploadManager";
const steps = {
  HASH: "Checking the file",
  SEND: "Uploading",
  JOIN: "Joining the parts",
  STOPPED: "Stopped",
  DONE: "Uploaded",
};
// The upload of this model: how far it is, and how it goes on after a break.
// `u` runs in this browser, `stored` is what the server kept of an earlier try.
export function UploadCard({ modelId, u, stored, t }) {
  const pick = useRef(null);
  if (!u && !stored) return null;
  const running = isRunning(u),
    percent = u?.percent ?? stored.percent,
    name = u?.name ?? stored.name,
    whole = !u && stored.state === "STORED";
  return (
    <section className="enggCard bimUpload" data-step={u?.step ?? "BROKEN"}>
      <DeskSection
        title={t("Upload")}
        icon={CloudUpload}
        summary={t("{n} %", { n: percent })}
      >
        <div className="bimUploading">
          <b>{name}</b>
          <progress max="100" value={percent} aria-label={t("Upload")} />
          <p role="status">
            {t(steps[u?.step] ?? "The upload stopped before the end")} ·{" "}
            {t("{n} %", { n: percent })}
          </p>
          <Failed words={u?.step === "STOPPED" ? u.error : ""} t={t} />
          {running && (
            <small>
              {t("You can open other pages of the ERP. Keep this window open.")}
            </small>
          )}
          {!u && !whole && (
            <small>
              {t("Choose the same file again. The parts that arrived are not sent twice.")}
            </small>
          )}
          {!running && u?.step !== "DONE" && (
            <div className="enggActs">
              {u && !u.refused && u.work ? (
                <button type="button" className="primary" onClick={() => goOn(modelId)}>
                  {t("Go on")}
                </button>
              ) : whole ? (
                <button type="button" className="primary" onClick={() => finishStored(modelId, stored)}>
                  {t("Go on")}
                </button>
              ) : (
                <button type="button" className="primary" onClick={() => pick.current.click()}>
                  {t(u ? "Choose another file" : "Go on")}
                </button>
              )}
              <input
                ref={pick}
                type="file"
                accept=".ifc"
                hidden
                aria-label={t("Model file (.ifc)")}
                onChange={(e) => {
                  const file = e.target.files[0];
                  if (!file) return;
                  forget(modelId);
                  upload(modelId, { file, note: u?.work?.note, drawings: u?.work?.drawings });
                }}
              />
            </div>
          )}
          {stored && !u && <small>{sizeText(stored.size)}</small>}
        </div>
      </DeskSection>
    </section>
  );
}
