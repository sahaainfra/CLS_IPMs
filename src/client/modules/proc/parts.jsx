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
  ISSUED: "Done",
  WITHDRAWN: "Late",
  CANCELLED: "Late",
};
// The colour of the budget's answer.
export const gateTone = (result) =>
  ({ Blocked: "Late", Warning: "Waiting", Allowed: "Done" })[result] ?? "";
export const paise = (v) => Math.round(Number(v || 0) * 100);
export const plain = (n, unit) => (n ? String(n / unit) : "");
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
export function Shell({ title, back, error = null, t, selection = "" }) {
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} back={back} />
      {error ? (
        <ApiState error={error} t={t} />
      ) : selection ? (
        <div className="panel padBox">
          <button type="button" onClick={back}>
            {t(selection)}
          </button>
        </div>
      ) : (
        <div className="panel padBox" role="status">
          {t("Loading")}
        </div>
      )}
    </div>
  );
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
