export { compressImage } from "../device/camera";
import { uploadFile } from "../files/upload";
import { ownerKey } from "../device/syncQueue";
import { api } from "../api/client";
import { sendMedia } from "./outbox";
export async function sendPhoto(actor, projectId, image) {
  const blob = await (await fetch(image.photo)).blob();
  const file = new File([blob], "chat.jpg", { type: "image/jpeg" });
  return uploadFile(
    actor,
    { file, facts: { ...image.facts, projectId } },
    "CHAT",
  );
}
export async function sendScan(actor, project, code) {
  await api("ui/qr/resolve", { query: { code } });
  return sendMedia(project, { code }, crypto.randomUUID(), ownerKey(actor));
}
