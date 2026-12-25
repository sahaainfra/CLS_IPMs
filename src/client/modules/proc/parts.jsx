import { useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader } from "../../platform/workdesk/PageHeader";
// The colour of a status word.
export const tones = {
  APPROVED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
  TO_INDENT: "Waiting",
  INDENTED: "Done",
  ORDERED: "Done",
  BLOCKED: "Late",
  NOT_IN_BUDGET: "Late",
  WAITING_ITEM_CODE: "Waiting",
  ITEM_CODE: "Waiting",
  ON_HOLD: "Late",
  EXPIRED: "Late",
  SENT: "Waiting",
  CLOSED: "Done",
};
export const milli = (text) => Math.round(Number(text) * 1000);
// One request at a time, with one key until it succeeds.
export function useSend(base, t) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  async function send(path, method, body, done) {
    lock(true);
    fail("");
    key.current ||= crypto.randomUUID();
    try {
      const data = await api(base + path, { method, body, key: key.current });
      key.current = "";
      done(data);
    } catch (e) {
      // A refused request may be corrected, so it is a new request.
      if (e.status) key.current = "";
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { busy, send, error: error && <p role="alert">{t(error)}</p> };
}
export function Shell({ title, back, error, t }) {
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} back={back} />
      {error ? (
        <ApiState error={error} t={t} />
      ) : (
        <div className="panel padBox" role="status">
          {t("Loading")}
        </div>
      )}
    </div>
  );
}
// Saves a PDF that the server makes.
export async function savePaper(path, fileName) {
  const res = await fetch("/api/v1/" + path);
  if (!res.ok) throw Error("Download failed");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
// The way out of a line that the budget stops, for a person who may take it.
export function ReviseBudget({ revision: r, project, go, t }) {
  if (!r?.canAmend) return null;
  return (
    <button
      type="button"
      onClick={() =>
        go("/bud/budget", "All", r.open?.id || r.budgetId, project, {
          q: [r.reasonType, r.wbsCode, r.item].join("~"),
        })
      }
    >
      {r.open
        ? t("Add to Rev") + " " + r.open.revision
        : t("Start a budget revision")}
    </button>
  );
}
