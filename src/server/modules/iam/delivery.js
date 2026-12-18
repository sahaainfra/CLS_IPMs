import { mkdirSync, writeFileSync } from "node:fs";
import { token } from "../../platform/auth/crypto.js";
export function delivery(config) {
  return async (message) => {
    if (config.mode === "development") {
      console.info("Development only", message.resetLink || message.code);
      mkdirSync("data/mail", { recursive: true, mode: 0o700 });
      writeFileSync("data/mail/" + token() + ".json", JSON.stringify(message), {
        mode: 0o600,
      });
      return;
    }
    if (
      !config.relay ||
      !config.relayToken ||
      !config.relay.startsWith("https://")
    )
      throw Error("Configure the delivery relay");
    const response = await fetch(config.relay, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + config.relayToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error("Delivery failed");
  };
}
