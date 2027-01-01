import { MachineBadge } from "../../platform/design/MachineBadge";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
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
  const [photos, attach] = useState({});
  const [live, read] = useState({});
  const slots = selected?.photoSlots ?? [];
  const meters =
    kind === "logs"
      ? ["opening", "closing"]
      : kind === "fuel-dip"
        ? ["dip"]
        : [];
  const [machine, choose] = useState(null);
  const machineId = machine ?? fields.machineId;
  const profile = opts.machines.find((m) => m.id === machineId);
  const km = profile?.meter === "KM";
  const val = (k) => Number(live[k] ?? fields[k] ?? 0);
  const work = km ? val("working") : val("closing") - val("opening");
  function consumption(litres, hours, limit) {
    if (!hours || hours < 0 || litres < 0) return t("Check hours");
    const rate = litres / hours;
    return (
      <strong className={limit && rate * 1000 > limit ? "plantWarning" : ""}>
        {rate.toLocaleString("en-IN")} {t("L/h")} · {t("Limit")}{" "}
        {limit ? limit / 1000 : t("No limit")}
      </strong>
    );
  }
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
      defaultValue:
        fields[key] ??
        {
          day: opts.day,
          operator: actor.name,
          available: opts.hoursPerDay,
          shift: "Day",
          basis: "DAY",
          fuelIncluded: "No",
          operatorIncluded: "No",
          paidIdle: "No",
          paidBreakdown: "No",
        }[key] ??
        "",
      "aria-invalid": !!error?.fields?.[key],
    };
    return (
      <label className={type === "date" ? "short" : undefined}>
        {t(label)}
        {options ? (
          <select
            {...props}
            onChange={
              key === "machineId" ? (e) => choose(e.target.value) : undefined
            }
          >
            <option value="">
              {t(
                optional
                  ? ({
                      meter: "Use machine setting",
                      wbsCode: "Without a work",
                    }[key] ?? "No linked request")
                  : "Choose",
              )}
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
      const evidence = { ...local?.plant.photos, ...photos };
      if (
        kind === "logs" &&
        event.nativeEvent.submitter?.value === "submit" &&
        !slots.includes("opening") &&
        !evidence.opening
      )
        throw Error("Attach the opening meter photo");
      const outcome = await saveDraft(actor, kind, body, evidence);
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
        {t(kind === "logs" ? "Submit shift to foreman" : "Submit")}
      </button>
    </>
  );
  return (
    <>
      <nav className={"plantLinks" + (kind === "logs" ? " logLinks" : "")}>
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
      <form
        key={local?.key || "entry"}
        className={"stack" + (kind === "logs" ? " plantShift" : "")}
        onSubmit={save}
        onInput={(e) => {
          if (kind === "logs")
            read(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {meters.length > 0 && (
          <section className="panel padBox plantPhotos">
            {meters.map((position) => (
              <div key={projectId + position}>
                {slots.includes(position) ? (
                  <strong>
                    {t(position)} · {t("Photo saved")}
                  </strong>
                ) : (
                  <>
                    <PhotoPicker
                      label={t(
                        {
                          opening: "Opening meter photo",
                          closing: "Closing meter photo",
                          dip: "Dip photo",
                        }[position],
                      )}
                      language={actor.language}
                      context={{ projectId, purpose: "METER" }}
                      receive={(v) =>
                        attach((current) => ({
                          ...current,
                          [position]: { file: v.file, facts: v.facts },
                        }))
                      }
                    />
                    {(photos[position] || local?.plant.photos?.[position]) && (
                      <small role="status">{t("Photo ready")}</small>
                    )}
                  </>
                )}
              </div>
            ))}
          </section>
        )}
        <section className="panel padBox stack">
          {(selected || kind !== "logs") && (
            <h2>
              {selected
                ? selected.number + " · " + t(selected.state)
                : t("Site details")}
            </h2>
          )}
          <div className="plantFields fields">
            {(kind !== "logs" || data.choices.length > 1) && (
              <label>
                {t("Project")}
                <select
                  value={projectId}
                  disabled={!!selected || !!local || !!saved}
                  onChange={(e) => {
                    choose("");
                    attach({});
                    read({});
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
            )}
            {input(
              "day",
              [
                "allocations",
                "requisitions",
                "hire-agreements",
                "resource-plans",
              ].includes(kind)
                ? "Start date"
                : "Date",
              "date",
            )}
            {kind === "logs" &&
              input("shift", "Shift", "text", ["Day", "Night"])}
            {[
              "allocations",
              "requisitions",
              "hire-agreements",
              "resource-plans",
            ].includes(kind) && input("through", "End date", "date")}
          </div>
        </section>
        <section key={projectId + local?.key} className="panel padBox stack">
          {kind !== "logs" && (
            <h2>
              {t(
                kind.startsWith("fuel")
                  ? "Diesel"
                  : kind === "logs"
                    ? "Shift and meter"
                    : "Equipment",
              )}
            </h2>
          )}
          <div className="plantFields fields">
            {(fleet || ["allocations", "logs", "fuel-issue"].includes(kind)) &&
              input("machineId", "Machine", "text", opts.machines)}
            {profile?.code && (
              <strong>
                <MachineBadge machine={profile} />
                {profile.code}
              </strong>
            )}
            {kind === "allocations" && warning && (
              <strong className="plantWarning">{t(warning)}</strong>
            )}
            {["hire-agreements", "owning-cost"].includes(kind) &&
              input(
                "machineClass",
                "Machine class item",
                "text",
                undefined,
                true,
              )}
            {kind === "hire-agreements" && (
              <>
                {input("basis", "Hire basis", "text", ["HOUR", "DAY", "MONTH"])}
                {input("rate", "Agreed rate", "number")}
                {input(
                  "changes",
                  "New rates (YYYY-MM-DD amount, …)",
                  "text",
                  undefined,
                  true,
                )}
                {input("paidIdle", "Idle paid", "text", ["Yes", "No"])}
                {input("paidBreakdown", "Breakdown paid", "text", [
                  "Yes",
                  "No",
                ])}
                {input(
                  "minimum",
                  "Minimum days or hours",
                  "number",
                  undefined,
                  true,
                )}
                {input(
                  "mobilisation",
                  "Mobilisation",
                  "number",
                  undefined,
                  true,
                )}
                {input("deductions", "Deductions", "number", undefined, true)}
                {input("fuelIncluded", "Fuel included", "text", ["Yes", "No"])}
                {input("operatorIncluded", "Operator included", "text", [
                  "Yes",
                  "No",
                ])}
                {input("gstCode", "GST code", "text", undefined, true)}
              </>
            )}
            {kind === "owning-cost" && (
              <>
                {input("owning", "Owning", "number")}
                {input("operating", "Operating", "number")}
                {input("meter", "Meter unit", "text", ["HOUR", "KM"], true)}
                {input("hours", "Hours or km", "number")}
                {input("operator", "Operator cost", "number", undefined, true)}
                {input("repairs", "Repairs", "number", undefined, true)}
                {input("dieselCost", "Diesel cost", "number", undefined, true)}
                {input("idleHours", "Idle hours", "number", undefined, true)}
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
                {input("operator", "Operator")}
                {input("wbsCode", "Work (WBS)", "text", opts.works ?? [], true)}
                {input("available", "Available hours", "number")}
                {input(
                  "opening",
                  km ? "Opening (km)" : "Opening meter (h)",
                  "number",
                )}
                {input(
                  "closing",
                  km ? "Closing (km)" : "Closing meter (h)",
                  "number",
                )}
                {km ? (
                  input("working", "Working hours", "number")
                ) : (
                  <label>
                    {t("Working hours")}
                    <output>
                      {Math.max(0, work).toLocaleString("en-IN")} {t("h")}
                    </output>
                  </label>
                )}
                {input("idle", "Idle hours", "number", undefined, true)}
                {input("idleReason", "Idle reason", "text", undefined, true)}
                {input(
                  "breakdown",
                  "Breakdown hours",
                  "number",
                  undefined,
                  true,
                )}
                {input("diesel", "Diesel (L)", "number", undefined, true)}
                {input(
                  "idleDiesel",
                  "Of which idle (L)",
                  "number",
                  undefined,
                  true,
                )}
                {input("slip", "Diesel slip", "text", undefined, true)}
              </>
            )}
            {kind.startsWith("fuel") && (
              <>
                {kind === "fuel-issue" && (
                  <>
                    {input("slip", "Diesel slip", "text", undefined, true)}
                    {input("line", "Slip line", "number", undefined, true)}
                  </>
                )}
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
        {kind === "logs" && (
          <section className="panel padBox stack">
            <h2>{t("Diesel check")}</h2>
            <div>
              {t("Running")} ·{" "}
              {consumption(
                val("diesel") - val("idleDiesel"),
                work,
                profile?.limit_milli,
              )}
            </div>
            <div>
              {t("Idle")} ·{" "}
              {consumption(
                val("idleDiesel"),
                val("idle"),
                profile?.idle_limit_milli ?? profile?.limit_milli,
              )}
            </div>
            <small>
              {t("By submitting, I attest attendance and the opening meter.")}
            </small>
          </section>
        )}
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
