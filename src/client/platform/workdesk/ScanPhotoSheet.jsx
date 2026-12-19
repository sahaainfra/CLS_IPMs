import { useState } from "react";
import { Camera, ScanLine, ChevronDown, MapPin } from "lucide-react";
import { scanTargets } from "./scanTargets";
import { allowed } from "./workFilters";

import { PhotoField as PhotoPicker } from "../forms/capture";
export { PhotoPicker };
export function CodeScanner({ receive }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  async function decode(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const detector = new window["BarcodeDetector"]();
      const [item] = await detector.detect(await createImageBitmap(file));
      receive(item.rawValue);
    } catch {
      setError(
        "Scan unavailable. Enter the code below or allow camera access in browser settings.",
      );
    }
  }
  return (
    <div className="scanBox">
      <label>
        Scan QR or barcode
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={decode}
        />
      </label>
      <p>{error}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) receive(code.trim());
        }}
      >
        <input
          aria-label="Record code"
          placeholder="PO-1187"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="primary">Use code</button>
      </form>
    </div>
  );
}
export function ScanPhotoSheet({ access, attach, scan, openPage, t }) {
  const [image, setImage] = useState(null);
  const [scanner, show] = useState(false);
  if (scanner)
    return (
      <>
        <CodeScanner receive={scan} />
        <button onClick={() => show(false)}>Back</button>
      </>
    );
  return (
    <>
      <div className="pickers">
        <PhotoPicker label="Take photo" receive={setImage} />
        <button onClick={() => show(true)}>
          <ScanLine />
          Scan code
        </button>
        <PhotoPicker gallery label="From gallery" receive={setImage} />
      </div>
      {image && (
        <>
          <img className="thumb" src={image.photo} alt="Attachment" />
          <p>{image.stamp}</p>
        </>
      )}
      <button onClick={openPage}>{t("Open scanner page")}</button>
      <h3>Use the photo for</h3>
      {scanTargets
        .filter((entry) => allowed(entry, access))
        .map(({ id, icon: Icon, labelKey, hintKey, route }) => (
          <button
            className="target"
            key={id}
            onClick={() => attach(route, image)}
          >
            <span className="iconTile">
              <Icon />
            </span>
            <span>
              <b>{labelKey}</b>
              <span className="muted">{hintKey}</span>
            </span>
            <ChevronDown />
          </button>
        ))}
      <p className="banner">
        <MapPin />
        Time and GPS when allowed. Demo saves locally. Allow camera and location
        in browser settings or use gallery.
      </p>
    </>
  );
}
