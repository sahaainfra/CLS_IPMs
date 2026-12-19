import { api } from "../api/client";
export function sendMedia(project, body, key, owner) {
  return api("msg/media", { method: "POST", project, body, key, owner });
}
