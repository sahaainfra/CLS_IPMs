import { useState, useRef } from "react";
import { Camera, ScanLine, FileImage, ChevronDown, MapPin } from "lucide-react";
import { scanTargets } from "./scanTargets";
import { allowed } from "./workFilters";
import { compressImage } from "../messages/media";
export function PhotoPicker({
  label,
  receive,
  gallery = false,
  facing = "environment",
}) {
  const input = useRef(null);
  const [status, setStatus] = useState("");
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    setStatus("Preparing photo…");
    try {
      const result = await compressImage(file);
      setStatus("");
      receive(result);
    } catch {
      setStatus("Unable to read photo. Try a smaller image.");
    }
  }
  return (
    <>
      <button aria-label={label} onClick={() => input.current.click()}>
        {gallery ? <FileImage /> : <Camera />}
        <span>{label}</span>
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/*"
        capture={
          gallery ? undefined : facing === "user" ? "user" : "environment"
        }
        onChange={load}
      />
      {status && <span role="status">{status}</span>}
    </>
  );
}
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
export function ScanPhotoSheet({ access, attach, scan }) {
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
