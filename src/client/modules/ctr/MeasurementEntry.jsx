import { useEffect, useState } from "react";
import { api } from "../../platform/api/client";
import { PhotoField } from "../../platform/forms/capture";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fileRows } from "../fin/readChart";
import { saveTemplate, readSheet } from "../proc/sheetFile";
import { money, pct } from "./OrderList";
import { todayIST } from "../../../shared/today";
import { enqueue, ownerKey, syncItem } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";

const path = "ctr/measurements";
const steel = [
  ["mark", "Bar mark"],
  ["diameter", "Diameter"],
  ["bars", "Number of bars"],
  ["length", "Cutting length"],
];
export const qty = (n, u) => (n / 1000).toFixed(3) + " " + u;
const pile = [
  ["mark", "Pile mark"],
  ["cutoff", "Cut-off level"],
  ["founding", "Founding level"],
  ["bored", "Bored length"],
  ["rock", "Rock length"],
  ["theoretical", "Theoretical concrete"],
  ["actual", "Actual concrete"],
];
export function fields(kind, unit) {
  if (kind === "dimensions")
    return [
      ["description", "Description"],
      ["number", "Number"],
      ["length", "Length"],
      ["breadth", "Breadth"],
      ["depth", "Depth"],
    ].slice(0, unit === "m" ? 3 : /[²2]/.test(unit) ? 4 : 5);
  if (kind === "steel") return steel;
  if (kind === "count")
    return [
      ["number", "Number"],
      ["marks", "Marks"],
    ];
  if (kind === "milestone") return [["achieved", "Achieved"]];
  return pile;
}
export async function queueMeasurement(actor, jms) {
  const item = { owner: ownerKey(actor), key: crypto.randomUUID(), jms };
  await enqueue(item);
  return syncItem(item, sendFile);
}
// A line that this sheet measures.
const used = (l) => !!(l.rows.length || l.balanceOf || l.useDaily);
// The area and the place inside the site, as they stand on the sheet.
const placeOf = (f) =>
  [f.area, String(f.place ?? "").trim()].filter(Boolean).join(" · ");
function Line({
  item: i,
  t,
  line,
  update,
  detail,
  balances,
  corrections,
  projectId,
  id,
  actor,
  place,
}) {
  const [preview, set] = useState(null),
    [error, fail] = useState("");
  const rows = line.rows;
  useEffect(() => {
    set(null);
    if (!rows.length || line.balanceOf || !navigator.onLine) return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        api(path + "/preview", {
          method: "POST",
          signal: c.signal,
          body: {
            projectId,
            id,
            itemId: i.id,
            rows,
            partBp: line.partBp,
            correctionOf: line.correctionOf,
          },
        })
          .then((x) => {
            set(x.error ? null : x);
            fail(x.error || "");
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          }),
      350,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [
    rows,
    line.partBp,
    line.correctionOf,
    line.balanceOf,
    i.id,
    projectId,
    id,
  ]);
  const change = (n, k, v) =>
    update({ rows: rows.map((r, j) => (j === n ? { ...r, [k]: v } : r)) });
  const add = (deduct) =>
    update({ useDaily: false, rows: [...rows, { number: 1, deduct }] });
  const due = balances.filter((x) => x.work_order_item_id === i.id);
  return (
    <section className="panel padBox jmsCard">
      <h2>{i.description}</h2>
      <small>
        {i.code} → {i.wbs_code} · {qty(i.quantity_milli, i.unit)}
      </small>
      {line.useDaily && <b>{t("Daily")}</b>}
      <label>
        {t("Activity")}
        <select
          value={line.activityId || ""}
          onChange={(e) => update({ activityId: e.target.value })}
        >
          <option value="">{t("Choose activity")}</option>
          {i.activities.map((a) => (
            <option value={a.id} key={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </label>
      {due.length > 0 && (
        <label>
          {t("Balance payment")}
          <select
            value={line.balanceOf || ""}
            onChange={(e) =>
              update({ balanceOf: e.target.value, partBp: 10000, rows: [] })
            }
          >
            <option value="">{t("New work")}</option>
            {due.map((r) => (
              <option key={r.id} value={r.id}>
                {r.reference} · {pct((10000 - r.part_bp) / 100)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!line.balanceOf &&
        corrections.some((x) => x.work_order_item_id === i.id) && (
          <label>
            {t("Correction")}
            <select
              value={line.correctionOf || ""}
              onChange={(e) => {
                const id = e.target.value;
                update({
                  correctionOf: id,
                  activityId:
                    corrections.find((x) => x.id === id)?.activity_id ||
                    line.activityId,
                  partBp: 10000,
                });
              }}
            >
              <option value="">{t("New work")}</option>
              {corrections
                .filter((x) => x.work_order_item_id === i.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    − {x.reference}
                  </option>
                ))}
            </select>
          </label>
        )}
      {line.correctionOf && (
        <label>
          {t("Reason")}
          <input
            required
            value={line.reason || ""}
            onChange={(e) => update({ reason: e.target.value })}
          />
        </label>
      )}
      {!line.balanceOf && (
        <>
          {i.kind === "steel" && (
            <div className="jmsActions">
              <button
                type="button"
                onClick={() => saveTemplate("BBS", steel, "BBS")}
              >
                {t("Excel template")}
              </button>
              <label>
                {t("Upload schedule")}
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={async (e) => {
                    try {
                      const file = e.target.files[0],
                        rows = readSheet(await fileRows(file), steel, []);
                      update({ useDaily: false, rows });
                      fail("");
                    } catch {
                      fail("Check measurement rows");
                    }
                  }}
                />
              </label>
            </div>
          )}
          {rows.map((r, n) => (
            <fieldset className="jmsFields" key={n}>
              <legend>
                {t(r.deduct ? "Deduction" : "Row")} {n + 1}
              </legend>
              {fields(i.kind, i.unit).map(([k, label]) => (
                <label key={k}>
                  {t(label)}
                  {k === "achieved" ? (
                    <input
                      type="checkbox"
                      checked={!!r[k]}
                      onChange={(e) => change(n, k, e.target.checked)}
                    />
                  ) : (
                    <input
                      value={
                        k === "marks" ? (r[k] || []).join(",") : (r[k] ?? "")
                      }
                      inputMode={
                        ["description", "marks", "mark"].includes(k)
                          ? "text"
                          : "decimal"
                      }
                      onChange={(e) =>
                        change(
                          n,
                          k,
                          k === "marks"
                            ? e.target.value.split(",")
                            : e.target.value,
                        )
                      }
                    />
                  )}
                </label>
              ))}
              <button
                type="button"
                onClick={() => update({ rows: rows.filter((_, j) => j !== n) })}
              >
                {t("Remove")}
              </button>
            </fieldset>
          ))}
          <div className="jmsActions">
            <button type="button" onClick={() => add(false)}>
              {"+ " + t("Add row")}
            </button>
            {i.kind === "dimensions" && (
              <button type="button" onClick={() => add(true)}>
                {"− " + t("Deduction")}
              </button>
            )}
          </div>
          {detail && rows.length > 0 && (
            <div className="jmsFields">
              <label>
                {t("Claim")} ({i.unit})
                <input
                  inputMode="decimal"
                  defaultValue={
                    line.claimMilli == null ? "" : line.claimMilli / 1000
                  }
                  onChange={(e) =>
                    update({
                      claimMilli:
                        e.target.value === ""
                          ? null
                          : Math.round(Number(e.target.value) * 1000),
                    })
                  }
                />
              </label>
              <label>
                {t("Part rate")} %
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max="100"
                  defaultValue={(line.partBp ?? 10000) / 100}
                  onChange={(e) =>
                    update({ partBp: Math.round(Number(e.target.value) * 100) })
                  }
                />
              </label>
              {line.partBp < 10000 && (
                <label>
                  {t("Reason")}
                  <input
                    value={line.reason || ""}
                    onChange={(e) => update({ reason: e.target.value })}
                  />
                </label>
              )}
            </div>
          )}
        </>
      )}
      {error && rows.length > 0 && <p role="alert">{t(error)}</p>}
      <div>
        {t("Previous")} {qty(preview?.previous ?? i.previous, i.unit)}
        {preview && (
          <>
            {" "}
            · {t("This quantity")} <b>{qty(preview.qty, i.unit)}</b> ·{" "}
            {t("Cumulative")} {qty(preview.total, i.unit)} ·{" "}
            {money(preview.amount)}
            {line.claimMilli != null && (
              <>
                {" "}
                · {t("Difference")} {qty(line.claimMilli - preview.qty, i.unit)}
              </>
            )}
          </>
        )}
      </div>
      <progress max={i.quantity_milli} value={preview?.total ?? i.previous} />
      {preview?.warning && (
        <b>
          {t("Close to the order")} · {pct(preview.warning)}
        </b>
      )}
      {place !== null && used(line) && (
        <DrawingRefPicker
          actor={actor}
          projectId={projectId}
          wbsCode={i.wbs_code}
          activityId={line.activityId}
          locationId={place}
          refs={line.drawingRefs ?? null}
          removed={line.drawingsRemoved}
          change={({ refs, removed }) =>
            update({ drawingRefs: refs, drawingsRemoved: removed })
          }
        />
      )}
    </section>
  );
}
export function MeasurementEntry({ data: d, t, actor, m, done }) {
  const [orderId, pick] = useState(m?.work_order_id || ""),
    [book, select] = useState(m?.book_no || ""),
    [photos, attach] = useState([]),
    [final, end] = useState(!!m?.final),
    [words, write] = useState(""),
    [busy, lock] = useState(false),
    [place, stand] = useState(m?.location.split(" · ").slice(1).join(" · ") ?? ""),
    [message, fail] = useState("");
  const [lines, edit] = useState(() =>
    Object.fromEntries(
      (m?.lines || []).map((l) => [
        l.work_order_item_id,
        {
          itemId: l.work_order_item_id,
          activityId: l.activity_id,
          useDaily: !!l.working.daily?.length,
          rows: l.working.rows || [],
          partBp: l.part_bp,
          claimMilli: l.claim_milli,
          reason: l.working.reason,
          balanceOf: l.balance_of,
          correctionOf: l.correction_of,
          drawingRefs: l.drawingRefs,
          drawingsRemoved: l.drawingsRemoved ?? [],
        },
      ]),
    ),
  );
  const o = d.orders.find((o) => o.id === orderId),
    books = d.books.filter((b) => b.work_order_id === orderId);
  const saved = m?.location.split(" · ") || [],
    area = d.places.includes(saved[1]) ? saved[1] : "";
  async function save(e) {
    e.preventDefault();
    if (busy || !o) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      ask = e.nativeEvent.submitter?.value === "ask";
    const body = {
      ...f,
      projectId: d.project,
      version: m?.version,
      workOrderId: o.id,
      revision: o.revision,
      book,
      final,
      finalWords: final ? words.trim() : undefined,
      location: [f.site, placeOf(f)].filter(Boolean).join(" · "),
      lines: Object.values(lines).filter(used),
    };
    lock(true);
    fail("");
    try {
      const result = await queueMeasurement(actor, {
        path: path + (m ? "/" + m.id : ""),
        method: m ? "PATCH" : "POST",
        body,
        photos,
        ask,
      });
      if (result.queued) {
        fail("Draft queued on this device");
        return;
      }
      done(result.result.id);
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <form
      className="jmsStack"
      onSubmit={save}
      onChange={(e) =>
        stand(placeOf(Object.fromEntries(new FormData(e.currentTarget))))
      }
    >
      <section className="panel padBox jmsFields">
        <label>
          {t("Work order")}
          <select
            required
            disabled={!!m}
            value={orderId}
            onChange={(e) => {
              const v = e.target.value;
              pick(v);
              edit({});
              select(d.books.find((b) => b.work_order_id === v)?.book_no || "");
            }}
          >
            <option value="">{t("Choose an approved work order")}</option>
            {d.orders.map((x) => (
              <option key={x.id} value={x.id}>
                {x.reference} · {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Measurement book")}
          <input
            list="jmsBooks"
            readOnly={!!m}
            required
            value={book}
            onChange={(e) => select(e.target.value)}
          />
          <datalist id="jmsBooks">
            {books.map((b) => (
              <option key={b.id}>{b.book_no}</option>
            ))}
          </datalist>
        </label>
        <label>
          {t("Page")}
          <input
            readOnly
            value={
              m?.book_page ??
              (books.find((b) => b.book_no === book)?.pages_used || 0) + 1
            }
          />
        </label>
        <label>
          {t("Site")}
          <select name="site" defaultValue={m?.location.split(" · ")[0]}>
            {d.sites.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {d.places.length > 0 && (
          <label>
            {t("Area")}
            <select name="area" defaultValue={area}>
              <option value="">—</option>
              {d.places.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Location")}
          <input
            name="place"
            defaultValue={saved.slice(area ? 2 : 1).join(" · ")}
          />
        </label>
        {["from", "to", "drawing", "drawingRevision", "diaryDay"].map((k, n) =>
          // The drawings are picked at each line, never typed.
          d.pickDrawings && k.startsWith("drawing") ? null : (
            <label key={k}>
              {t(
                [
                  "From",
                  "To",
                  "Drawing number",
                  "Drawing revision",
                  "Site diary day",
                ][n],
              )}
              <input
                required={n !== 4}
                name={k}
                type={n < 2 || n === 4 ? "date" : "text"}
                defaultValue={
                  [
                    m?.measured_from || todayIST(),
                    m?.measured_to || todayIST(),
                    m?.drawing,
                    m?.drawing_revision,
                    m?.diary_day,
                  ][n] || ""
                }
              />
            </label>
          ),
        )}
      </section>
      {o?.items.map((i) => {
        const line = lines[i.id] || {
          itemId: i.id,
          activityId: i.activities.length === 1 ? i.activities[0].id : "",
          rows: [],
        };
        return (
          <Line
            key={i.id}
            {...{
              item: i,
              t,
              line,
              detail: d.detail,
              actor,
              place: d.pickDrawings ? place : null,
              projectId: d.project,
              balances: o.balances,
              corrections: o.corrections,
              id: m?.id,
            }}
            update={(changes) =>
              edit((prev) => ({ ...prev, [i.id]: { ...line, ...changes } }))
            }
          />
        );
      })}
      <div className="panel padBox">
        <PhotoField
          language={actor.language}
          label={t("Add photo")}
          context={{ projectId: d.project, purpose: "OTHER" }}
          receive={(photo) => attach((list) => [...list, photo])}
        />
        {t("Photos")} ·{" "}
        {photos.length + (m?.files.filter((f) => f.photo).length || 0)}
      </div>
      <section className="panel padBox jmsFields">
        <label className="jmsCheck">
          <input
            type="checkbox"
            checked={final}
            onChange={(e) => end(e.target.checked)}
          />
          {t("Final measurement")}
        </label>
        {final && (
          <label>
            {t("Why some items were not done")}
            <input
              value={words}
              maxLength={500}
              onChange={(e) => write(e.target.value)}
            />
          </label>
        )}
      </section>
      {message && <p role="alert">{t(message)}</p>}
      <PhoneActionBar t={t}>
        <button type="submit" disabled={!o || busy}>
          {t("Save")}
        </button>
        <button
          type="submit"
          value="ask"
          className="primary"
          disabled={!o || busy}
        >
          {t("Ask for signature")}
        </button>
      </PhoneActionBar>
    </form>
  );
}
