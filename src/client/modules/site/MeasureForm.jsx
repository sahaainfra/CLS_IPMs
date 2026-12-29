// The details of one measured row, and the work that a new row is taken from.
import { useId, useState } from "react";
import { Check, Plus, Search, Trash2 } from "lucide-react";
import { sumUp } from "../../../shared/siteDesk";
import {
  checkWords,
  dimensionsOf,
  dimensionWords,
  needsReason,
  workedMilli,
} from "../../../shared/siteMeasure";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { ItemWait } from "./DeskItem";
import { doneBy } from "./measureParts";
import { quantity } from "./deskParts";
// The activities of the schedule. An activity can be done by our gang, or by the
// subcontractor who has an item of its order for this work.
function WorkList({ projectId, pick, t }) {
  const [text, find] = useState(""),
    { data, error } = useServerData(
      true,
      "site/measures/work",
      "",
      { projectId, q: text },
      "",
      true,
    );
  return (
    <div className="siteForm">
      <label className="measureFind">
        <span>
          <Search size={14} aria-hidden="true" /> {t("Find the activity")}
        </span>
        <input
          type="search"
          value={text}
          maxLength={100}
          onChange={(e) => find(e.target.value)}
        />
      </label>
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : !data.length ? (
        <p role="status">{t("No activity found")}</p>
      ) : (
        <ul className="measureWork">
          {data.map((a) => (
            <li key={a.activityId} data-activity={a.activityCode}>
              <b>{a.activity}</b>
              <small>{a.activityCode}</small>
              <ul className="siteRows">
                <li>
                  <button
                    type="button"
                    className="workRow sitePick deskRow"
                    onClick={() =>
                      pick({ ...a, orders: undefined, doneBy: "OWN" })
                    }
                  >
                    <b>{t("Our gang")}</b>
                  </button>
                </li>
                {a.orders.map((o) => (
                  <li key={o.workOrderItemId}>
                    <button
                      type="button"
                      className="workRow sitePick deskRow"
                      onClick={() =>
                        pick({ ...a, orders: undefined, ...o, doneBy: "SUBCONTRACTOR" })
                      }
                    >
                      <span>
                        <b>{o.subcontractor}</b>
                        <small>
                          {o.orderNo} {t("item")} {o.itemNo} · {o.itemText}
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export function AddRow({ projectId, close, pick, t }) {
  return (
    <Overlay title={t("Add row")} close={close} t={t}>
      <WorkList {...{ projectId, pick, t }} />
    </Overlay>
  );
}
// ---------- the dimensions ----------
function Dimensions({ unit, rows, change, weights, t }) {
  const keys = dimensionsOf(unit),
    set = (n, k, v) =>
      change(rows.map((r, i) => (i === n ? { ...r, [k]: v } : r))),
    total = workedMilli(unit, rows, weights);
  return (
    <fieldset className="measureDims">
      <legend>{t("Dimensions")}</legend>
      {rows.map((r, n) => (
        <div key={n} className="measureDim" data-dimension={n + 1}>
          {keys.map((k) =>
            k === "deduct" ? (
              <label key={k} className="measureDeduct">
                <input
                  type="checkbox"
                  checked={!!r.deduct}
                  onChange={(e) => set(n, k, e.target.checked)}
                />
                {t(dimensionWords[k])}
              </label>
            ) : k === "diameter" ? (
              <label key={k}>
                {t(dimensionWords[k])}
                <select
                  required
                  value={r[k] ?? ""}
                  onChange={(e) => set(n, k, Number(e.target.value))}
                >
                  <option value="" disabled>
                    {t("Choose")}
                  </option>
                  {Object.keys(weights).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label key={k}>
                {t(dimensionWords[k])}
                {["mark", "description"].includes(k) ? (
                  <input
                    required
                    maxLength={60}
                    value={r[k] ?? ""}
                    onChange={(e) => set(n, k, e.target.value)}
                  />
                ) : (
                  <input
                    required
                    type="number"
                    inputMode="decimal"
                    min={["bars", "number"].includes(k) ? 1 : 0.001}
                    step={["bars", "number"].includes(k) ? 1 : 0.001}
                    value={r[k] ?? ""}
                    onChange={(e) =>
                      set(n, k, e.target.value === "" ? "" : Number(e.target.value))
                    }
                  />
                )}
              </label>
            ),
          )}
          <button
            type="button"
            aria-label={t("Remove") + " " + (n + 1)}
            onClick={() => change(rows.filter((_, i) => i !== n))}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      <div className="siteButtons">
        <button
          type="button"
          onClick={() =>
            change([
              ...rows,
              keys.includes("number") ? { number: 1 } : {},
            ])
          }
        >
          <Plus size={15} aria-hidden="true" />
          {t("Add dimensions")}
        </button>
        {rows.length > 0 && (
          <output data-worked>
            {t("Done")} {quantity(total, unit)}
          </output>
        )}
      </div>
    </fieldset>
  );
}
// ---------- the elements of the drawing ----------
// What was measured stands beside what the approved quantities of these elements
// say. The second is an estimate and is never written as work done.
function Elements({ workItemId, day, unit, picked, change, t }) {
  const { data } = useServerData(true, "site/needs", "", { workItemId, day });
  if (!data?.elements.length) return null;
  const ids = picked?.map((e) => e.id) ?? data.picks,
    known = data.elements.filter((e) => ids.includes(e.id)),
    toggle = (e) =>
      change(
        known.some((x) => x.id === e.id)
          ? known.filter((x) => x.id !== e.id)
          : [...known, e],
      ),
    sums = sumUp(data.lines, ids).filter((g) => g.unit === unit);
  return (
    <fieldset className="measureDims">
      <legend>{t("Elements that were measured")}</legend>
      <div className="siteElements">
        {data.elements.map((e) => {
          const on = known.includes(e);
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={on}
              data-element={e.code}
              onClick={() => toggle(e)}
            >
              {on && <Check size={14} aria-hidden="true" />}
              {e.code}
            </button>
          );
        })}
      </div>
      {sums.map((g) => (
        <p key={g.id} className="siteNote" data-estimate>
          {t("Estimate from approved quantities")} ·{" "}
          {[g.material, g.grade].filter(Boolean).join(" ")} · {quantity(g.gross, g.unit)}
        </p>
      ))}
    </fieldset>
  );
}
// ---------- one row ----------
export function RowForm({
  row,
  wordsOf,
  form,
  actor,
  projectId,
  day,
  close,
  done,
  remove,
  t,
}) {
  const [r, set] = useState(row),
    list = useId(),
    change = (more) => set((old) => ({ ...old, ...more })),
    whole = (text) => (text === "" ? null : Number(text)),
    worked = r.working.length
      ? workedMilli(r.unit, r.working, form.barWeights)
      : null,
    now = worked === null ? r : { ...r, quantity: String(worked / 1000) },
    asked = wordsOf(now).filter((w) => needsReason.includes(w));
  if (!r.activityId)
    return (
      <Overlay title={t("Choose the activity")} close={close} t={t}>
        <WorkList
          {...{ projectId, t }}
          pick={(x) =>
            change({
              activityId: x.activityId,
              activity: x.activity,
              wbsCode: r.wbsCode ?? x.wbsCode,
              ...(x.workOrderItemId && x),
              location: r.location || x.location,
              // The unit of the planned work stays the unit of its row.
              unit: x.workOrderItemId ? x.unit : (r.unit ?? x.unit),
            })
          }
        />
      </Overlay>
    );
  return (
    <Overlay title={r.activity ?? "Details"} close={close} t={t}>
      <form
        className="siteForm"
        data-form="row"
        onSubmit={(e) => {
          e.preventDefault();
          done(now);
        }}
      >
        <p>
          <b>{doneBy(r, t)}</b>
          {r.itemText && <> · {r.itemText}</>}
        </p>
        <label>
          {t("Place")}
          <input
            required
            maxLength={200}
            list={list}
            value={r.location}
            onChange={(e) => change({ location: e.target.value })}
          />
          <datalist id={list}>
            {form.places.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        <div className="sitePair">
          <label>
            {t("Done")} · {r.unit}
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              readOnly={r.working.length > 0}
              value={r.working.length ? (worked ?? 0) / 1000 : r.quantity}
              onChange={(e) => change({ quantity: e.target.value })}
            />
          </label>
          {!r.workOrderItemId && !r.workItemId ? (
            <label>
              {t("Unit")}
              <input
                required
                maxLength={20}
                value={r.unit ?? ""}
                onChange={(e) => change({ unit: e.target.value, working: [] })}
              />
            </label>
          ) : (
            <p className="measurePlan">
              {t("Planned")}
              <b>{quantity(r.plannedMilli, r.unit)}</b>
            </p>
          )}
        </div>
        {r.room && (
          <p className="siteNote" data-room>
            {t(
              r.room.word === "BEYOND_ORDER"
                ? "Left in the work order"
                : "Left in the budget",
            )}{" "}
            {quantity(Math.max(0, r.room.most - r.room.before), r.unit)}
          </p>
        )}
        {dimensionsOf(r.unit) && (
          <Dimensions
            unit={r.unit}
            rows={r.working}
            weights={form.barWeights}
            change={(working) => change({ working })}
            t={t}
          />
        )}
        <label>
          {t(asked.length ? "Reason" : "Reason, if any")}
          <textarea
            rows={2}
            maxLength={300}
            required={asked.length > 0}
            value={r.reason ?? ""}
            onChange={(e) => change({ reason: e.target.value })}
          />
          {asked.map((w) => (
            <small key={w} className="siteGap">
              {t(checkWords[w])}
            </small>
          ))}
        </label>
        <div className="sitePair">
          <label>
            {t("Crew at work")}
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="10000"
              value={r.crew ?? ""}
              onChange={(e) => change({ crew: whole(e.target.value) })}
            />
          </label>
          <label>
            {t("Crew needed")}
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="10000"
              value={r.crewNeeded ?? ""}
              onChange={(e) => change({ crewNeeded: whole(e.target.value) })}
            />
          </label>
        </div>
        <label>
          {t("Foreman")}
          <input
            maxLength={200}
            value={r.foreman ?? ""}
            onChange={(e) => change({ foreman: e.target.value })}
          />
        </label>
        {r.workItemId && (
          <Elements
            workItemId={r.workItemId}
            {...{ day, t }}
            unit={r.unit}
            picked={r.elements}
            change={(elements) => change({ elements })}
          />
        )}
        <DrawingRefPicker
          {...{ actor, projectId }}
          wbsCode={r.wbsCode ?? ""}
          activityId={r.activityId}
          refs={r.drawingRefs?.length ? r.drawingRefs : null}
          removed={r.drawingsRemoved ?? []}
          change={({ refs, removed }) =>
            change({ drawingRefs: refs, drawingsRemoved: removed })
          }
        />
        <div className="siteActs">
          {remove && (
            <button type="button" onClick={remove}>
              {t("Take the row off")}
            </button>
          )}
          <button className="primary">{t("Take over")}</button>
        </div>
      </form>
    </Overlay>
  );
}
