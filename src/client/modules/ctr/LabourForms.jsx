import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { Row } from "./labourParts";
const diaryTitle = "Site diary",
  promiseTitle = "Committed labour";
const minus = (day, n) =>
  new Date(Date.parse(day) - n * 86400000).toISOString().slice(0, 10);
// The people of one day, by trade. The trades of the promise stand ready.
export function DiaryForm({ d, f, t, close, done }) {
  const start = (day) => {
    const row = f.days.find((r) => r.day === day),
      last = row?.trades.length ? row : (f.latest ?? f.days.at(-1));
    return (last?.trades ?? []).map((x) => ({
      trade: x.trade,
      workers: row?.actual == null ? "" : String(x.actual ?? 0),
    }));
  };
  const [day, choose] = useState(d.today),
    [rows, set] = useState(() => start(d.today)),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const total = rows.reduce((n, r) => n + Number(r.workers || 0), 0),
    change = (i, more) =>
      set((list) => list.map((r, k) => (k === i ? { ...r, ...more } : r)));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    fail("");
    try {
      await api("ctr/sub-labour", {
        method: "POST",
        body: {
          projectId: d.project,
          subcontractorId: f.id,
          day,
          rows: rows
            .filter((r) => r.trade.trim())
            .map((r) => ({
              trade: r.trade.trim(),
              workers: Number(r.workers || 0),
            })),
        },
      });
      done();
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={diaryTitle} close={close} t={t}>
      <form className="jmsPage jmsStack noteForm" onSubmit={save}>
        <Row label={f.name}>{t("{n} workers", { n: total })}</Row>
        <label>
          {t("Date")}
          <input
            type="date"
            required
            value={day}
            min={minus(d.today, 31)}
            max={d.today}
            onChange={(e) => {
              choose(e.target.value);
              set(start(e.target.value));
            }}
          />
        </label>
        {rows.map((r, i) => (
          <div className="labourLine" key={i}>
            <label>
              {t("Trade")}
              <input
                required
                value={r.trade}
                onChange={(e) => change(i, { trade: e.target.value })}
              />
            </label>
            <label>
              {t("On site")}
              <input
                required
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={r.workers}
                onChange={(e) => change(i, { workers: e.target.value })}
              />
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={() => set((x) => [...x, { trade: "", workers: "" }])}
        >
          <Plus size={16} aria-hidden="true" />
          {t("Add a trade")}
        </button>
        {error && <p role="alert">{t(error)}</p>}
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !rows.length}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// What was promised by trade and dates. A change needs its reason.
export function ManpowerForm({ d, f, t, dates, close }) {
  const [rev, bump] = useState(0),
    [open, choose] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const { data } = useServerData(
      true,
      "ctr/sub-manpower",
      d.project,
      { subcontractorId: f.id },
      String(rev),
    ),
    own = data?.firms[0];
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const v = new FormData(e.currentTarget),
      old = open !== "new" && open;
    lock(true);
    fail("");
    try {
      await api("ctr/sub-manpower" + (old ? "/" + old.id : ""), {
        method: old ? "PATCH" : "POST",
        body: {
          projectId: d.project,
          workers: Number(v.get("workers")),
          from: v.get("from"),
          to: v.get("to"),
          reason: v.get("reason"),
          ...(old
            ? { version: old.version }
            : { workOrderId: v.get("order"), trade: v.get("trade") }),
        },
      });
      choose(null);
      bump((n) => n + 1);
    } catch (x) {
      fail(x.message);
    } finally {
      lock(false);
    }
  }
  return (
    <Overlay title={promiseTitle} close={close} t={t}>
      <div className="jmsPage jmsStack noteForm">
        {!own && <p role="status">{t("Loading…")}</p>}
        {own && !open && (
          <>
            {!own.commitments.length && (
              <p role="status">{t("No committed labour yet")}</p>
            )}
            {own.commitments.map((m) => (
              <div key={m.id} className="labourPromise">
                <Row label={m.trade}>{t("{n} workers", { n: m.workers })}</Row>
                <small>
                  {m.order} · {dates(m.from)} – {dates(m.to)}
                  {m.reason && " · " + m.reason}
                </small>
                {m.history.map((h, i) => (
                  <small key={i}>
                    {dates(h.at)} · {h.by} ·{" "}
                    {t("{n} workers", { n: h.workers })} · {h.reason}
                  </small>
                ))}
                {data.can.committed && (
                  <button type="button" onClick={() => choose(m)}>
                    {t("Change")}
                  </button>
                )}
              </div>
            ))}
            {data.can.committed && own.orders.length > 0 && (
              <button type="button" onClick={() => choose("new")}>
                <Plus size={16} aria-hidden="true" />
                {t("Add a trade")}
              </button>
            )}
          </>
        )}
        {own && open && (
          <form className="jmsStack" onSubmit={save}>
            {open === "new" ? (
              <>
                <label>
                  {t("Work order")}
                  <select name="order" required>
                    {own.orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Trade")}
                  <input name="trade" required maxLength={60} />
                </label>
              </>
            ) : (
              <Row label={open.trade}>{open.order}</Row>
            )}
            <label>
              {t("Workers")}
              <input
                name="workers"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                required
                defaultValue={open.workers ?? ""}
              />
            </label>
            <div className="jmsFields">
              <label>
                {t("From")}
                <input
                  name="from"
                  type="date"
                  required
                  defaultValue={open.from ?? ""}
                />
              </label>
              <label>
                {t("To")}
                <input
                  name="to"
                  type="date"
                  required
                  defaultValue={open.to ?? ""}
                />
              </label>
            </div>
            <label>
              {t("Reason for the change")}
              <textarea
                name="reason"
                rows={2}
                maxLength={300}
                required={open !== "new" || own.commitments.length > 0}
              />
            </label>
            {error && <p role="alert">{t(error)}</p>}
            <div className="noteActs">
              <button type="button" onClick={() => choose(null)}>
                {t("Back")}
              </button>
              <button className="primary" disabled={busy}>
                {t("Save")}
              </button>
            </div>
          </form>
        )}
      </div>
    </Overlay>
  );
}
