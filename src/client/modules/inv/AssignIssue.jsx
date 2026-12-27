import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
export function AssignIssue({ data, t, reload }) {
  const [open, show] = useState(false),
    [pending, set] = useState(data.assignment?.pending),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const { data: options } = useServerData(
    open,
    "ctr/material-recons",
    data.project,
  );
  if (data.assignment?.firm)
    return (
      <p className="panel padBox">
        {t("Received by")} {data.assignment.firm}
      </p>
    );
  if (!data.assignment) return null;
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const o = options?.orders.find((o) => o.id === f.get("order"));
    lock(true);
    fail("");
    try {
      const b = await api("inv/issues/" + data.id + "/assign-subcontractor", {
        method: "POST",
        body: data.assignment.approve
          ? { approve: true, reason: f.get("reason") }
          : pending
            ? { code: f.get("code") }
            : {
                workOrderId: o?.id,
                subcontractorId: o?.partnerId,
                reason: f.get("reason"),
              },
      });
      if (b.pending) set(true);
      else reload();
    } catch (err) {
      fail(err.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="panel padBox jmsStack">
      <button onClick={() => show(!open)}>
        {t("Link to a subcontractor")}
      </button>
      {open && (
        <form className="jmsFields" onSubmit={submit}>
          {data.assignment.approve ? (
            <b>{data.assignment.order}</b>
          ) : pending ? (
            <label>
              {t("Enter the code")}
              <input name="code" inputMode="numeric" required />
            </label>
          ) : (
            <label>
              {t("Work order")}
              <select required name="order">
                {options?.orders
                  .filter((o) => o.state !== "CLOSED")
                  .map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.reference} · {o.firm}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {(!pending || data.assignment.approve) && (
            <label>
              {t("Reason")}
              <input required name="reason" />
            </label>
          )}
          <button className="primary" disabled={busy}>
            {t(
              data.assignment.approve
                ? "Approve"
                : pending
                  ? "Confirm"
                  : "Send code",
            )}
          </button>
          {pending && !data.assignment.approve && (
            <button type="button" onClick={() => set(false)}>
              {t("Resend code")}
            </button>
          )}
          {error && <b role="alert">{t(error)}</b>}
        </form>
      )}
    </div>
  );
}
