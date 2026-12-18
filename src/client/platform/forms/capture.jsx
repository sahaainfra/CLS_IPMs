import { useRef, useState } from "react";
import { Camera, FileImage } from "lucide-react";
import { compressImage, photoFacts } from "../device/camera";
import { words } from "../../modules/files/labels";
export const accepted =
  "image/jpeg,image/png,image/webp,image/heic,application/pdf";
export function validFile(file) {
  return (
    file &&
    accepted.split(",").includes(file.type) &&
    file.size > 0 &&
    file.size <= (file.type === "application/pdf" ? 25 : 15) * 1024 * 1024
  );
}
export async function prepareAttachment(file, context, language = "en") {
  if (!validFile(file)) throw Error("invalid");
  if (file.type === "application/pdf")
    return { file, facts: context, photo: null, stamp: null };
  if (file.type === "image/heic")
    return { file, facts: await photoFacts(context), photo: null, stamp: null };
  return { ...(await compressImage(file, context, language)), file };
}
export function PhotoField({
  label,
  receive,
  gallery = false,
  facing = "environment",
  context = undefined,
  language = "en",
}) {
  const input = useRef(null),
    [status, setStatus] = useState("");
  const t = words(language);
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    setStatus("preparing");
    try {
      const result = context
        ? await prepareAttachment(file, context, language)
        : await compressImage(file, {}, language);
      setStatus("");
      receive(result);
    } catch {
      setStatus("invalid");
    }
  }
  return (
    <>
      <button
        type="button"
        disabled={status === "preparing"}
        aria-label={label}
        onClick={() => input.current.click()}
      >
        {gallery ? <FileImage /> : <Camera />}
        <span>{label}</span>
      </button>
      <input
        hidden
        ref={input}
        type="file"
        accept={gallery && context ? accepted : "image/*"}
        capture={
          gallery ? undefined : facing === "user" ? "user" : "environment"
        }
        onChange={load}
      />
      {status && <span role="status">{t(status)}</span>}
    </>
  );
}
