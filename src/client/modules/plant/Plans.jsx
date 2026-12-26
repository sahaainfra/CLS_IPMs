import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";

export function PlanList({ rows, t }) {
  if (!rows?.length) return <small>{t("No plan")}</small>;
  return rows.map((r) => {
    const suffix = r.unit === "HOUR" ? " h" : r.unit === "KM" ? " km" : "";
    const show = (n) => n.toLocaleString("en-IN") + suffix;
    return (
      <article key={r.id} className="panel padBox detail stack">
        <b>
          {r.checklist} · {t(r.classId ? "Class" : "Machine")}
        </b>
        <span>
          {t("Every")} {show(r.interval)}
          {!suffix && " " + t("days")} · {t("Last at")} {show(r.last)}
        </span>
        <span>
          {t("Next at")} {show(r.next)} ·{" "}
          <strong className={r.overdue ? "error" : ""}>{t(r.label)}</strong>
        </span>
        <small>
          {r.critical && t("Critical") + " · "}
          {t("Warning before")} {show(r.warning)}
        </small>
      </article>
    );
  });
}
export function ServicePlans({ actor, machine, t, go }) {
  const [n, retry] = useState(0);
  const { data, error } = useServerData(
    actor.userId,
    "plant/pm/due",
    machine.projectId,
    { equipmentId: machine.id },
    String(n),
  );
  return (
    <div className="panel padBox stack detail">
      <h2>{t("Service set-up")}</h2>
      {error ? (
        <button onClick={() => retry(n + 1)}>{t("Try again")}</button>
      ) : data ? (
        <PlanList rows={data.rows} t={t} />
      ) : (
        <small role="status">{t("Loading")}</small>
      )}
      {actor.permissions.includes("plant.machine.create") && (
        <button
          onClick={() =>
            go("/plant/pm-schedule", "All", machine.id, machine.projectId, {
              tab: "plan",
            })
          }
        >
          {t("Change the plan")}
        </button>
      )}
    </div>
  );
}
export function PlanForm({ choices, route, t, open }) {
  const [prior, replace] = useState(""),
    [id, set] = useState(route.id || ""),
    [unit, choose] = useState("HOUR"),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const p =
    choices.find((p) => p.machines.some((m) => m.id === id)) || choices[0];
  const plan = useServerData(!!id, "plant/pm/plans", p.projectId, {
    equipmentId: id,
  });
  async function save(e) {
    e.preventDefault();
    wait(true);
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      await api("plant/pm/plans", {
        method: "POST",
        body: {
          ...body,
          projectId: p.projectId,
          machineId: id,
          unit,
          critical: !!body.critical,
          byClass: !!body.byClass,
        },
      });
      say("Submitted for approval");
    } catch (err) {
      say(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form className="panel padBox stack" onSubmit={save}>
      <h2>{t("Service set-up")}</h2>
      <div className="plantFields fields">
        <label>
          {t("Machine")}
          <select
            required
            value={id}
            onChange={(e) => {
              replace("");
              set(e.target.value);
            }}
          >
            <option value="">{t("Choose")}</option>
            {choices.flatMap((c) =>
              c.machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              )),
            )}
          </select>
        </label>
        <label>
          {t("Plan")}
          <select
            name="replacesId"
            value={prior}
            onChange={(e) => replace(e.target.value)}
          >
            <option value="">{t("New")}</option>
            {plan.data?.rows
              .filter((r) => r.sourceMachine === id)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.number}
                </option>
              ))}
          </select>
        </label>
        {prior && (
          <>
            <label>
              {t("Reason type")}
              <select name="reasonType">
                <option value="CORRECTION">{t("Correction")}</option>
                <option value="SCOPE_CHANGE">{t("Scope change")}</option>
                <option value="OTHER">{t("Other")}</option>
              </select>
            </label>
            <label>
              {t("Reason")}
              <input name="reason" minLength={10} required />
            </label>
          </>
        )}
        <label>
          {t("Service date")}
          <input type="date" name="day" defaultValue={p.day} required />
        </label>
        <label>
          {t("Meter")}
          <select value={unit} onChange={(e) => choose(e.target.value)}>
            <option value="HOUR">{t("Hours")}</option>
            <option value="KM">{t("km")}</option>
            <option value="DAY">{t("days")}</option>
          </select>
        </label>
        <label>
          {t("Every")}
          <input name="interval" type="number" required min="1" />
        </label>
        <label>
          {t("Last at")}
          <input
            key={unit}
            name={unit === "DAY" ? "lastDay" : "last"}
            type={unit === "DAY" ? "date" : "number"}
            step={unit === "DAY" ? 1 : "0.001"}
            required
          />
        </label>
        <label>
          {t("Warning before")}
          <input
            name="warning"
            type="number"
            required
            min="0"
            defaultValue="0"
          />
        </label>
        <label>
          {t("Checklist")}
          <input name="checklist" required maxLength={200} />
        </label>
        <label className="masterCheck">
          <input type="checkbox" name="byClass" />
          {t("Apply to class")}
        </label>
        <label className="masterCheck">
          <input type="checkbox" name="critical" />
          {t("Critical")}
        </label>
      </div>
      <PlanList rows={plan.data?.rows} t={t} />
      {message && <p role="status">{t(message)}</p>}
      <div className="plantLinks">
        <button type="button" onClick={() => open("", {})}>
          {t("Close")}
        </button>
        <button
          className="primary"
          disabled={busy || message === "Submitted for approval"}
        >
          {t("Submit for approval")}
        </button>
      </div>
    </form>
  );
}
export function Bill({ actor, t, r }) {
  const [message, say] = useState("");
  async function attach(f) {
    try {
      const key = crypto.randomUUID(),
        owner = ownerKey(actor);
      const file = await sendFile({ ...f, key, owner });
      await api("plant/job-cards/" + r.id + "/files", {
        method: "POST",
        key,
        owner,
        body: { projectId: r.projectId, fileId: file.id },
      });
      say("Bill attached");
    } catch (err) {
      say(err.message);
    }
  }
  return (
    <div className="stack">
      <b>{t("Service and repair bills")}</b>
      <div className="plantLinks">
        {[false, true].map((gallery) => (
          <PhotoPicker
            gallery={gallery}
            language={actor.language}
            key={String(gallery)}
            context={{ projectId: r.projectId, purpose: "OTHER" }}
            receive={attach}
            label={t(gallery ? "From gallery" : "Take photo")}
          />
        ))}
      </div>
      {message && <span role="status">{t(message)}</span>}
    </div>
  );
}
