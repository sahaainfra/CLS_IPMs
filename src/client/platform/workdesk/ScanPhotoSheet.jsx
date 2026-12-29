import { SaveCapture } from "./CaptureRecord";
import { useState } from "react";
import { Camera, ScanLine, ChevronDown, MapPin } from "lucide-react";
import { scanTargets } from "./scanTargets";
import { allowed } from "./workFilters";

import { PhotoField as PhotoPicker } from "../forms/capture";
export { PhotoPicker };
// The text of the QR or barcode on a picture. It throws where none is seen.
export async function readCode(file) {
  if (window["BarcodeDetector"]) {
    const bitmap = await createImageBitmap(file);
    try {
      const [found] = await new window["BarcodeDetector"]().detect(bitmap);
      if (found?.rawValue) return found.rawValue;
    } finally {
      bitmap.close();
    }
  }
  const { BrowserMultiFormatReader } = await import("@zxing/library"),
    url = URL.createObjectURL(file);
  try {
    return (await new BrowserMultiFormatReader().decodeFromImageUrl(url)).getText();
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function CodeScanner({ receive, t = (label) => label }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  async function submit(value) {
    try {
      await receive(value);
    } catch {
      setError("Record unavailable. Check the code and your access.");
    }
  }
  async function decode(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const value = await readCode(file);
      await submit(value);
    } catch {
      setError(
        "Scan unavailable. Enter the code below or allow camera access in browser settings.",
      );
    }
  }
  return (
    <div className="scanBox">
      <label>
        {t("Scan QR or barcode")}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={decode}
        />
      </label>
      <p>{t(error)}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) submit(code.trim());
        }}
      >
        <input
          aria-label={t("Record code")}
          placeholder={t("PO-1187")}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="primary">{t("Use code")}</button>
      </form>
    </div>
  );
}
export function ScanPhotoSheet({
  progress = undefined,
  access = [],
  attach = undefined,
  scan = undefined,
  openPage = undefined,
  t,
  actor,
  records = [],
  projects = [],
  project,
  home,
  record = null,
}) {
  const [image, setImage] = useState(null);
  const [scanner, show] = useState(false);
  const [site, choose] = useState(
    project || (projects.length === 1 ? projects[0].code : ""),
  );
  if (scanner)
    return (
      <>
        <CodeScanner receive={scan} />
        <button onClick={() => show(false)}>{t("Back")}</button>
      </>
    );
  return (
    <>
      <div className="pickers">
        {progress && <button onClick={progress}>{t("Progress photo")}</button>}
        <PhotoPicker
          label={t("Take photo")}
          language={actor?.language}
          receive={setImage}
        />
        {!record && (
          <button onClick={() => show(true)}>
            <ScanLine />
            {t("Scan code")}
          </button>
        )}
        <PhotoPicker
          gallery
          label={t("From gallery")}
          language={actor?.language}
          receive={setImage}
        />
      </div>
      {image && (
        <>
          <img className="thumb" src={image.photo} alt="Attachment" />
          <p>{image.stamp}</p>
          {actor && (
            <>
              {!project && (
                <select
                  aria-label={t("Project")}
                  value={site}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">{t("Choose project")}</option>
                  {projects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <SaveCapture
                {...{ actor, image, t }}
                record={record}
                projectId={site}
                done={home}
              />
            </>
          )}
        </>
      )}
      {!record && (
        <>
          <button onClick={openPage}>{t("Open scanner page")}</button>
          <h3>{t("Use the photo for")}</h3>
          {scanTargets
            .filter((entry) =>
              actor
                ? records.some(
                    (r) =>
                      r.route === entry.route &&
                      (!site || r.projectId === site),
                  )
                : allowed(entry, access),
            )
            .map(({ id, icon: Icon, labelKey, hintKey, route }) => (
              <button
                className="target"
                key={id}
                onClick={() => attach(route, image, site)}
              >
                <span className="iconTile">
                  <Icon />
                </span>
                <span>
                  <b>{t(labelKey)}</b>
                  <span className="muted">{t(hintKey)}</span>
                </span>
                <ChevronDown />
              </button>
            ))}
        </>
      )}
      <p className="banner">
        <MapPin />
        {actor
          ? t("Time and GPS when allowed. Saves offline, sends later.")
          : "Demo saves locally."}{" "}
        {t("Allow camera and location in browser settings or use gallery.")}
      </p>
    </>
  );
}
