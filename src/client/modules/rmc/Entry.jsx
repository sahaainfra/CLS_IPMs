import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useState } from "react";
import { materials } from "../../../shared/rmcPages";
import { useSiteData } from "./site";
import { api } from "../../platform/api/client";
import { FieldError } from "../../platform/workdesk/ApiState";
import { State, fmt, write, url } from "./Tools";
export const addTitle = {
  plants: "Add plant",
  "mix-designs": "New mix design",
  requisitions: "Ask for concrete",
  batches: "New batch",
  "delivery-tickets": "Make ticket",
  "transfer-rates": "New transfer rate",
};
export function Entry({ ctx, row, cancel }) {
  const { page, t, data, actor, route, open, refresh } = ctx,
    key = page.key;
  const site = key === "requisitions",
    delivery = key === "delivery-tickets",
    c = data.choices;
  const [body, set] = useState({
    day: data.day,
    projectId: row?.projectId || data.create[0],
    placement: "Pump",
    pourId: route.listParams.category || "",
    ...row?.fields,
    version: row?.version,
  });
  const [busy, wait] = useState(false),
    [error, fail] = useState(null),
    [total, measure] = useState(null),
    [attempt, retry] = useState(0);
  const p = body.projectId,
    options = (rows) => (rows || []).filter((r) => p === r.projectId),
    plants = options(c.plants),
    sites = options(c.sites),
    mixes = options(c.mixes),
    pours = options(c.pours),
    // The cards of the same grade that wait for their request.
    grade = mixes.find((m) => m.id === body.mixId)?.grade,
    cards = options(c.cards).filter((m) => m.grade === grade);
  const pour = pours.find((r) => r.id === body.pourId),
    machine = pour?.machines.find((m) => m.id === body.equipmentId);
  const preview = useSiteData(
    actor,
    site,
    "workflow/protocol",
    p,
    { preview: "1", docType: "RMC_REQUISITION" },
    String(attempt),
  );
  function change(k, v) {
    measure(null);
    fail(null);
    set({
      ...body,
      [k]: v,
      ...(k === "projectId"
        ? { mixId: "", siteId: "", plantId: "", pourId: "" }
        : {}),
      ...(["mixId", "projectId"].includes(k) ? { pourCardId: "" } : {}),
      ...(["pourId", "projectId"].includes(k)
        ? { equipmentId: "", batchId: "" }
        : {}),
    });
  }
  function input(k, label, type = "decimal") {
    return (
      <label key={k}>
        {t(label)}
        <input
          value={body[k] ?? ""}
          type={type === "decimal" ? "text" : type}
          aria-label={t(label)}
          inputMode={type === "decimal" ? "decimal" : undefined}
          onChange={(e) => change(k, e.target.value)}
        />
        <FieldError t={t} error={error} name={k} />
      </label>
    );
  }
  function select(k, label, list) {
    return (
      <label>
        {t(label)}
        <select
          aria-label={t(label)}
          value={body[k] || ""}
          onChange={(e) => change(k, e.target.value)}
        >
          <option value="">{t("Choose")}</option>
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <FieldError t={t} error={error} name={k} />
      </label>
    );
  }
  async function run(action) {
    wait(true);
    fail(null);
    try {
      if (action === "check") {
        const query = Object.fromEntries(
          Object.keys(materials).map((k) => [k, body[k] || ""]),
        );
        measure(
          (await api("rmc/mix-designs/check", { project: p, query }))
            .totalMilli,
        );
        return;
      }
      if (
        site &&
        !navigator.onLine &&
        (!body.location?.trim() ||
          !body.mixId ||
          !body.siteId ||
          !body.plantId ||
          !body.time ||
          !body.day ||
          !/^\d{1,6}(?:\.\d{1,3})?$/.test(body.quantity) ||
          Number(body.quantity) <= 0 ||
          !/^\d{1,6}(?:\.\d{1,3})?$/.test(body.slump))
      )
        throw Error("Complete all request fields before sending");
      const result = await write(
        ctx,
        row ? url(key, row.id) : "rmc/" + key,
        { ...body, truckNo: machine?.truckNo, submit: action === "send" },
        row ? "PATCH" : "POST",
        {},
        site,
      );
      if (result.queued) {
        open("");
        return;
      }
      refresh();
      open(result.id, {}, p);
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel padBox stack rmcEntry">
      <div className="heading">
        <h2>{t(row ? "Edit" : addTitle[key])}</h2>
        <button onClick={cancel}>{t("Cancel")}</button>
      </div>
      <div className="fields">
        {!row && data.create.length > 1 ? (
          select(
            "projectId",
            "Project",
            data.create.map((id) => ({ id, label: id })),
          )
        ) : (
          <b>{p}</b>
        )}
        {key === "plants" && (
          <>
            {input("name", "Plant name", "text")}
            {input("output", "Output (m³/h)")}
            {input("mixer", "Mixer size (m³)")}
          </>
        )}
        {["transfer-rates", "mix-designs"].includes(key) &&
          input("grade", "Grade", "text")}
        {site && (
          <>
            {select("siteId", "Site", sites)}
            {select("plantId", "Plant", plants)}
            {input("location", "Where", "text")}
            <div className="full">
              <b>{t("Grade")}</b>
              <DeskTabs>
                {mixes.map((m) => (
                  <button
                    key={m.id}
                    title={m.label}
                    aria-pressed={m.id === body.mixId}
                    onClick={() => change("mixId", m.id)}
                  >
                    {m.grade}
                    {mixes.filter((x) => x.grade === m.grade).length > 1
                      ? " · " + m.label
                      : ""}
                  </button>
                ))}
              </DeskTabs>
            </div>
          </>
        )}
        {["batches", "delivery-tickets"].includes(key) &&
          select("pourId", "Released request", pours)}
        {delivery && pour && (
          <>
            {select(
              "equipmentId",
              "Transit mixer",
              pour.machines.map((m) => ({
                ...m,
                label: [m.truckNo, m.driver].filter(Boolean).join(" · "),
              })),
            )}
            {select(
              "batchId",
              "Batch",
              pour.batches.map((r) => ({
                ...r,
                label: r.label + " · " + fmt(r.quantity_milli / 1000) + " m³",
              })),
            )}
          </>
        )}
        {!["plants", "mix-designs"].includes(key) &&
          input("day", site ? "Pour date" : "Date", "date")}
        {site && input("time", "Pour time", "time")}
        {site &&
          !row?.lock?.cardId &&
          cards.length > 0 &&
          select("pourCardId", "Pour card", cards)}
        {["batches", "delivery-tickets", "requisitions"].includes(key) &&
          input("quantity", "Quantity (m³)")}
        {site && (
          <>
            {input("slump", "Slump (mm)")}
            <div className="full chips">
              {["Pump", "Bucket", "Chute"].map((v) => (
                <button
                  key={v}
                  aria-pressed={v === body.placement}
                  onClick={() => change("placement", v)}
                >
                  {t(v)}
                </button>
              ))}
            </div>
          </>
        )}
        {key === "transfer-rates" && input("rate", "Rate (₹/m³)")}
        {["batches", "mix-designs"].includes(key) && (
          <>
            <h3 className="full">
              {t(
                key === "batches"
                  ? "Actual material (kg)"
                  : "Material per m³ (kg)",
              )}
            </h3>
            {Object.entries(materials).map(([k, v]) => input(k, v))}
            {key === "batches" ? (
              <>
                <p>
                  {t("Material tolerance")} ±{fmt(c.limits[p])}%
                </p>
                {input("cost", "Batch cost (₹)")}
              </>
            ) : (
              <button disabled={busy} onClick={() => run("check")}>
                {t("Check mix")}
                {total != null ? " · " + fmt(total / 1000) + " kg/m³" : ""}
              </button>
            )}
          </>
        )}
      </div>
      {site && (
        <div className="rmcPath">
          <h3>{t("It goes for approval")}</h3>
          {preview.data ? (
            <ol>
              {[
                { label: "Site", names: [preview.data.generatedBy.name] },
                ...preview.data.steps,
              ].map((s, i) => (
                <li key={i}>
                  <b>{t(s.label)}</b> · {s.names.join(", ") || t("Unassigned")}
                </li>
              ))}
            </ol>
          ) : (
            <State
              t={t}
              error={preview.error}
              retry={() => retry(attempt + 1)}
            />
          )}
        </div>
      )}
      {error && <strong role="alert">{t(error.message)}</strong>}
      <PhoneActionBar>
        {!delivery && (
          <button disabled={busy} onClick={() => run("draft")}>
            {t("Save draft")}
          </button>
        )}
        <button
          className="primary"
          disabled={busy}
          onClick={() => run("send")}
        >
          {t(
            site
              ? "Send request"
              : delivery
                ? "Make ticket"
                : "Submit for approval",
          )}
        </button>
      </PhoneActionBar>
    </section>
  );
}
