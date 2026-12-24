import { useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useServerData } from "../../platform/shell/useNavigation";

export const locale = (language) =>
  ({ te: "te-IN", hi: "hi-IN" })[language] ?? "en-IN";
const show = (day, language, options) =>
  new Date(day + "T00:00:00Z").toLocaleDateString(locale(language), {
    timeZone: "UTC",
    ...options,
  });
export const shortDay = (day, language) =>
  show(day, language, { weekday: "short", day: "2-digit", month: "short" });
export const fullDay = (day, language) =>
  show(day, language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export const monthName = (month, language) =>
  show(month + "-01", language, { month: "long", year: "numeric" });
export const dayNames = (language) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) =>
    show("2023-01-0" + (d + 1), language, { weekday: "short" }),
  );
export const nameOf = (h, language) =>
  (h && (language === "hi" ? h.hi : language === "te" ? h.te : null)) ||
  h?.en ||
  h?.name ||
  "";
export const number = (value) =>
  Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const hashQuery = () =>
  Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] ?? ""));

/** Reads one address, and saves with a key that a retry uses again. */
export function useBoard(path, query, t) {
  const [revision, reload] = useState(0),
    [busy, lock] = useState(false),
    [message, tell] = useState(null);
  const last = useRef(null);
  const { data, error } = useServerData(
    true,
    path,
    "",
    query,
    String(revision),
    true,
  );
  const refresh = () => reload((n) => n + 1);
  async function send(address, body, done = "Saved") {
    if (busy) return null;
    const signature = address + JSON.stringify(body);
    if (last.current?.signature !== signature)
      last.current = { signature, key: crypto.randomUUID() };
    lock(true);
    tell(null);
    try {
      const result = await api(address, {
        method: "POST",
        body,
        key: last.current.key,
      });
      last.current = null;
      if (done) tell({ text: t(done) });
      refresh();
      return result;
    } catch (failure) {
      tell({ text: t(failure.message), bad: true });
      return null;
    } finally {
      lock(false);
    }
  }
  return { data, error, busy, send, message, tell, refresh };
}
export function Loading({ error, refresh, t }) {
  return (
    <div className="panel padBox stack">
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button type="button" onClick={refresh}>
            {t("Try again")}
          </button>
        </>
      ) : (
        <p role="status">{t("Loading…")}</p>
      )}
    </div>
  );
}
export function Message({ message, t, close }) {
  return (
    <div aria-live="polite">
      {message && (
        <div
          className="panel calNote"
          role={message.bad ? "alert" : "status"}
          data-bad={!!message.bad}
        >
          <span>{message.text}</span>
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
        </div>
      )}
    </div>
  );
}
