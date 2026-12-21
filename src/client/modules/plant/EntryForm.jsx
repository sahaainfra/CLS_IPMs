import { fleetPage } from "../../../shared/fleet";
import { useEffect, useState } from "react";
import { FieldError } from "../../platform/workdesk/ApiState";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { pendingFiles, discard } from "../../platform/device/syncQueue";
import { saveDraft, submitDraft } from "./api";
import { operation } from "../../../shared/plantPages";
const listOf = (kind) =>
  ({ "fuel-issue": "fuel-issues", "fuel-dip": "fuel-tanks" })[kind] || kind;
export default function EntryForm({
  actor,
  kind,
  data,
  selected,
  t,
  go,
  open,
  refresh,
}) {
  const [queued, setQueued] = useState([]);
  const [projectId, setProject] = useState(
    selected?.projectId || data.choices[0].projectId,
  );
  const [saved, remember] = useState(null);
  const [busy, wait] = useState(false),
    [error, fail] = useState(null);
  const [local, restore] = useState(null);
  const fields = local?.plant.body || selected?.fields || {};
  const opts = data.choices.find((p) => p.projectId === projectId);
  const fleet = fleetPage(kind);
  const list = fleet || operation(listOf(kind));
  const [machine, choose] = useState(null);
  const machineId = machine ?? fields.machineId;
  const warning = opts.machines.find((m) => m.id === machineId)?.warning;
  useEffect(() => {
    const update = () =>
      pendingFiles(actor)
        .then((items) =>
          setQueued(
            items.filter(
              (i) =>
                i.plant?.kind === kind && i.plant.body.projectId === projectId,
            ),
          ),
        )
        .catch(() => {});
    const synced = () => {
      update();
      if (navigator.onLine) refresh();
    };
    update();
    window.addEventListener("cls-file-queue", update);
    window.addEventListener("cls-files-synced", synced);
    return () => {
      window.removeEventListener("cls-file-queue", update);
      window.removeEventListener("cls-files-synced", synced);
    };
  }, [kind, projectId]);
  function input(
    key,
    label,
    type = "text",
    options = undefined,
    optional = false,
  ) {
    const props = {
      name: key,
      required: !optional,
      defaultValue: fields[key] ?? (key === "day" ? opts.day : ""),
      "aria-invalid": !!error?.fields?.[key],
    };
    return (
      <label>
        {t(label)}
        {options ? (
          <select
            {...props}
            onChange={
              key === "machineId" ? (e) => choose(e.target.value) : undefined
            }
          >
            <option value="">
              {t(optional ? "No linked request" : "Choose")}
            </option>
            {options.map((o) => (
              <option key={o.id || o} value={o.id || o}>
                {o.name || t(o)}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...props}
            type={type}
            min={type === "number" ? "0" : undefined}
            step={type === "number" ? "0.001" : undefined}
            maxLength={key === "tag" ? 24 : 200}
          />
        )}
        <FieldError error={error} name={key} t={t} />
      </label>
    );
  }
  async function save(event) {
    event.preventDefault();
    const previous = local ? local.plant.body : saved || selected;
    const body = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      projectId,
      id: previous?.id,
      version: previous?.version,
    };
    wait(true);
    fail(null);
    try {
      const outcome = await saveDraft(actor, kind, body);
      if (local) {
        await discard(local);
        restore(null);
      }
      if (outcome.queued) {
        return;
      }
      const draft = outcome.result;
      if (event.nativeEvent.submitter?.value === "submit") {
        try {
          await submitDraft(kind, {
            projectId,
            id: draft.id,
            version: draft.version,
          });
        } catch (e) {
          remember(draft);
          throw e;
        }
        go(list.path, "All", draft.id, projectId);
      } else {
        refresh();
        open(draft.id);
      }
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  const actions = (
    <>
      <button disabled={busy} value="save">
        {t("Save draft")}
      </button>
      <button className="primary" disabled={busy} value="submit">
        {t("Submit")}
      </button>
    </>
  );
  return (
    <>
      <nav className="plantLinks">
        <button onClick={() => go(list.path)}>{t(list.label)}</button>
        {selected && (
          <button onClick={() => open("", fleet ? { tab: "edit" } : undefined)}>
            {t("New")}
          </button>
        )}
      </nav>
      {queued.map((item) => (
        <div className="panel padBox" key={item.key} role="status">
          {t(
            item.blocked
              ? "Check queued entry"
              : "Queued as draft · submit after sync",
          )}{" "}
          · {item.plant.body.note}
          {item.blocked && (
            <button onClick={() => restore(item)}>{t("Edit")}</button>
          )}
          <button
            onClick={() => {
              if (local?.key === item.key) restore(null);
              discard(item);
            }}
          >
            {t("Discard")}
          </button>
        </div>
      ))}
      <form key={local?.key || "entry"} className="stack" onSubmit={save}>
        <section className="panel padBox stack">
          <h2>
            {selected
              ? selected.number + " · " + t(selected.state)
              : t("Site details")}
          </h2>
          <div className="plantFields">
            <label>
              {t("Project")}
              <select
                value={projectId}
                disabled={!!selected || !!local || !!saved}
                onChange={(e) => {
                  choose("");
                  setProject(e.target.value);
                }}
              >
                {data.projects
                  .filter((p) =>
                    data.choices.some((c) => c.projectId === p.code),
                  )
                  .map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            {input(
              "day",
              [
                "allocations",
                "requisitions",
                "hire-agreements",
                "hire-bill",
                "resource-plans",
              ].includes(kind)
                ? "Start date"
                : "Date",
              "date",
            )}
            {[
              "allocations",
              "requisitions",
              "hire-agreements",
              "hire-bill",
              "resource-plans",
            ].includes(kind) && input("through", "End date", "date")}
          </div>
        </section>
        <section key={projectId + local?.key} className="panel padBox stack">
          <h2>
            {t(
              kind.startsWith("fuel")
                ? "Diesel"
                : kind === "logs"
                  ? "Shift and meter"
                  : "Equipment",
            )}
          </h2>
          <div className="plantFields">
            {(fleet || ["allocations", "logs", "fuel-issue"].includes(kind)) &&
              input("machineId", "Machine", "text", opts.machines)}
            {kind === "allocations" && warning && (
              <strong className="plantWarning">{t(warning)}</strong>
            )}
            {kind === "hire-agreements" &&
              input("rate", "Daily rate", "number")}
            {kind === "hire-bill" &&
              input(
                "agreementId",
                "Hire agreement",
                "text",
                opts.agreements.filter((r) => r.machineId === machineId),
              )}
            {kind === "owning-cost" && (
              <>
                {input("owning", "Owning", "number")}
                {input("operating", "Operating", "number")}
                {input("hours", "Running hours", "number")}
              </>
            )}
            {kind === "resource-plans" && input("units", "Required", "number")}
            {kind === "equipment" && (
              <>
                {input("tag", "Site tag")}
                {input("ownership", "Ownership", "text", ["Owned", "Hired"])}
              </>
            )}
            {kind === "allocations" &&
              input(
                "requestId",
                "Approved request",
                "text",
                opts.requests,
                true,
              )}
            {kind === "logs" && (
              <>
                {input("shift", "Shift", "text", ["Day", "Night"])}
                {input("opening", "Opening meter (h)", "number")}
                {input("closing", "Closing meter (h)", "number")}
                {input("available", "Available hours", "number")}
              </>
            )}
            {kind.startsWith("fuel") && (
              <>
                {input("storeId", "Store", "text", opts.stores)}
                {input(
                  "litres",
                  kind === "fuel-dip" ? "Closing dip (L)" : "Issued (L)",
                  "number",
                )}
              </>
            )}
            {input(
              "note",
              {
                equipment: "Equipment name",
                "hire-agreements": "Provider",
                "resource-plans": "Scenario",
                allocations: "Work location",
                requisitions: "Equipment needed",
              }[kind] || "Details",
            )}
          </div>
        </section>
        {saved && (
          <p role="status">
            {t("DRAFT")} · {saved.number}
          </p>
        )}
        {error && <p role="alert">{t(error.message)}</p>}
        <div className="nonphone plantSave">{actions}</div>
        <PhoneActionBar>{actions}</PhoneActionBar>
      </form>
      {data.rows.some((d) => d.editable) && (
        <section className="panel padBox stack">
          <h2>{t("My drafts and returns")}</h2>
          {data.rows
            .filter((d) => d.editable)
            .map((d) => (
              <button
                key={d.id}
                onClick={() => open(d.id, fleet ? { tab: "edit" } : undefined)}
              >
                {d.number} · {d.note} · {t(d.state)}
              </button>
            ))}
        </section>
      )}
    </>
  );
}
