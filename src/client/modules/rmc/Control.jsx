import { Lock as LockIcon } from "lucide-react";
import { cardsPath } from "../../../shared/qa";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Toolbar } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { materials } from "../../../shared/rmcPages";
import { useServerData } from "../../platform/shell/useNavigation";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { displayError } from "../../../shared/words/serverWording";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { Board } from "./Delivery";
import { Facts, State, Output, fmt, url, write } from "./Tools";

// No concrete before the OK: why the request is locked, and its pour card.
function Lock({ ctx, row }) {
  const { t, go, actor, hasPath } = ctx,
    { stop, cardId, reference, word } = row.lock;
  if (!stop && !cardId) return null;
  return (
    <div className={stop ? "rmcWarning" : undefined} data-lock={stop ? "" : undefined}>
      {stop ? (
        <>
          <LockIcon size={14} aria-hidden="true" />{" "}
          {displayError({ message: stop }, actor.language)}
        </>
      ) : (
        <small>
          {t("Pour card")} {reference} · {t(word)}
        </small>
      )}
      {cardId && hasPath(cardsPath) && (
        <button onClick={() => go(cardsPath, "All", cardId, row.projectId)}>
          {t("Pour card")} {reference}
        </button>
      )}
    </div>
  );
}
function Plan({ ctx, row, plan }) {
  const { t, go, refresh } = ctx;
  const [ids, pick] = useState(
      plan.machines.filter((m) => m.picked).map((m) => m.id),
    ),
    [slot, set] = useState(row.time || ""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [saved, notice] = useState("");
  const editable = row.schedule && row.approval === "APPROVED";
  const selected = plan.machines.filter((m) => ids.includes(m.id));
  const dirty = plan.machines.some((m) => m.picked !== ids.includes(m.id));
  const facts = Object.fromEntries(
    Object.entries(materials)
      .filter(([k]) => plan.materials[k] != null)
      .map(([k, label]) => [label, fmt(plan.materials[k] / 1000) + " kg"]),
  );
  const details = [
    plan.plant,
    plan.mix,
    fmt(plan.loads) + " " + t("loads"),
    fmt(plan.minutes) + " " + t("min"),
    row.day + " " + row.time,
    selected.map((m) => m.truckNo).join(", "),
    ...Object.entries(facts).map(([k, v]) => t(k) + " " + v),
  ].join(" · ");
  async function act(action) {
    wait(true);
    fail("");
    try {
      await write(
        ctx,
        url("requisitions", row.id) + "/" + action,
        {
          projectId: row.projectId,
          plantId: row.plantId,
          slot,
          version: row.version,
          equipmentIds: ids,
        },
        action === "machines" ? "PUT" : "POST",
      );
      notice("Saved");
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="panel padBox stack rmcPlan">
      <div>
        <small>
          {t("Batch plan")} · {row.projectId}
        </small>
        <h2>{row.title}</h2>
        <span>
          {row.grade} · {plan.mix} · {plan.plant}
        </span>
      </div>
      <div className="rmcPath">
        <div className="rmcSummary">
          <b>{fmt(row.quantity)} {t("m³")}</b>
          <b>
            {fmt(plan.loads)} {t("loads")}
          </b>
          <b>
            {fmt(plan.minutes)} {t("min")}
          </b>
        </div>
        <small>
          {fmt(plan.mixer / 1000)} {t("m³")} / {t("Transit mixer")} ·{" "}
          {fmt(plan.output / 1000)} {t("m³/h")} · {row.day} {row.time}
        </small>
      </div>
      <Lock {...{ ctx, row }} />
      <div className="chips">
        <button
          onClick={() => go("/rmc/requisitions", "All", row.id, row.projectId)}
        >
          {t("View request")}
        </button>
        {editable && row.productionState === "PENDING" && (
          <>
            <label>
              {t("Slot")}
              <input
                type="time"
                value={slot}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <button
              className="primary"
              disabled={busy || !!row.lock.stop}
              onClick={() => act("schedule")}
            >
              {t("Release to batching")}
            </button>
          </>
        )}
        {row.make &&
          !row.lock.stop &&
          ["SCHEDULED", "IN_PROGRESS"].includes(row.productionState) &&
          ["batches", "delivery-tickets"].map((k) => (
            <button
              key={k}
              disabled={dirty}
              className="primary"
              onClick={() =>
                go("/rmc/" + k, "All", "", row.projectId, {
                  tab: "new",
                  category: row.id,
                })
              }
            >
              {t(k === "batches" ? "New batch" : "Make ticket")}
            </button>
          ))}
      </div>
      {error && <span role="alert">{error}</span>}
      {saved && <small role="status">{t(saved)}</small>}
      <h3>{t("Machines for this pour")}</h3>
      {selected
        .filter((m) => m.warnings.length)
        .map((m) => (
          <div key={m.id} className="rmcWarning">
            <b>{m.truckNo}</b> · {m.warnings.join(" · ")} · {t("Swap")} /{" "}
            {t("Renew")}
          </div>
        ))}
      <div className="rmcMachines">
        {plan.machines
          .filter((m) => editable || m.picked)
          .map((m) => (
            <button
              key={m.id}
              disabled={!editable}
              aria-pressed={ids.includes(m.id)}
              onClick={() =>
                pick(
                  ids.includes(m.id)
                    ? ids.filter((id) => id !== m.id)
                    : [...ids, m.id],
                )
              }
            >
              <MachineBadge machine={{ machineType: m.type }} size={32} />
              <span>
                <b>
                  {ids.includes(m.id) ? "✓ " : ""}
                  {m.truckNo}
                </b>{" "}
                · {m.size}
                <small>
                  {m.paper} · {t(m.service)}
                </small>
              </span>
            </button>
          ))}
        {!editable && !selected.length && (
          <small>{t("No machines picked")}</small>
        )}
      </div>
      {editable && (
        <button disabled={busy || !dirty} onClick={() => act("machines")}>
          {t("Save machines")}
        </button>
      )}
      <h3>{t("Material for this plan")}</h3>
      <Facts t={t} facts={facts} />
      {!dirty && (
        <details>
          <summary>{t("Print batch plan")}</summary>
          <Output ctx={ctx} rows={[row]} single extra={details} />
        </details>
      )}
    </article>
  );
}
function QueuePlan({ ctx, row }) {
  const { actor, t, attempt, refresh } = ctx;
  const plan = useServerData(
    actor.userId,
    url("requisitions", row.id) + "/plan",
    row.projectId,
    undefined,
    String(attempt),
    true,
  );
  return plan.data ? (
    <Plan key={row.id + row.version} {...{ ctx, row }} plan={plan.data} />
  ) : (
    <State t={t} retry={refresh} error={plan.error} />
  );
}
export default function Control({ ctx }) {
  const { t, data, route } = ctx;
  const plants = data.choices.plants;
  const [plantId, choose] = useState(plants.length === 1 ? plants[0].id : "");
  const [selected, select] = useState(route.id),
    [status, set] = useState(
      route.q === "waiting" ? "Waiting for approval" : "All",
    );
  const rows = data.rows.filter(
    (r) =>
      (!plantId || r.plantId === plantId) &&
      (status === "All" || r.state === status),
  );
  const current = rows.find((r) => r.id === selected) || rows[0];
  return (
    <>
      <Toolbar
        t={t}
        active={!!plantId}
        search={
          <DeskTabs>
            {[
              "All",
              "Waiting for approval",
              "Approved",
              "Planned",
              "Pouring",
            ].map((k) => (
              <button
                key={k}
                aria-pressed={status === k}
                onClick={() => set(k)}
              >
                {t(k)}
              </button>
            ))}
          </DeskTabs>
        }
        filters={
          <label>
            {t("Plant")}
            <select value={plantId} onChange={(e) => choose(e.target.value)}>
              {plants.length > 1 && <option value="">{t("All")}</option>}
              {plants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <div className="rmcPanels">
        <section className="panel worklist rmcQueue">
          <h2>
            {t("Request queue")} · {fmt(rows.length)}
          </h2>
          {!rows.length && <p>{t("No matching records")}</p>}
          {rows.map((r) => (
            <div className="rmcRequest" key={r.id}>
              <WorkRow
                selected={current.id === r.id}
                row={{
                  title: r.title,
                  meta: r.meta,
                  date: r.projectId,
                  label: t(r.lock.stop ? "Locked" : r.state),
                  status: r.state === "Approved" ? "Done" : "Progress",
                }}
                onClick={() => {
                  select(r.id);
                  if (window.innerWidth < 950)
                    document
                      .getElementById("batchPlan")
                      ?.scrollIntoView({ block: "start" });
                }}
              />
              <div className="rmcSteps">
                {[{ label: "Site", state: "APPROVED" }, ...r.steps].map(
                  (st, i) => (
                    <span key={i}>
                      {st.state === "APPROVED" ? "✓" : "○"} {t(st.label)}
                    </span>
                  ),
                )}
              </div>
            </div>
          ))}
        </section>
        <div id="batchPlan">
          {current && <QueuePlan ctx={ctx} row={current} />}
        </div>
      </div>
      {data.delivery && <Board {...{ ctx, plantId }} />}
    </>
  );
}
