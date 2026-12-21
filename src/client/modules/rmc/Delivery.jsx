import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../../platform/api/client";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { StepBar } from "../../platform/workdesk/StepBar";
import {
  PhotoPicker,
  CodeScanner,
} from "../../platform/workdesk/ScanPhotoSheet";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { State, fmt, url, write } from "./Tools";

/** @returns {[string,()=>void]} */
function useLive(ctx) {
  const [tick, set] = useState(0);
  useEffect(() => {
    const refresh = () => {
      if (navigator.onLine) set((x) => x + 1);
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return [ctx.attempt + "." + tick, () => set((x) => x + 1)];
}
export function TicketCard({ ctx, row }) {
  const { go, t } = ctx;
  return (
    <button
      className={"rmcTruck" + (row.noPhoto ? " overdue" : "")}
      onClick={() => go("/rmc/receipt", "All", row.id, row.projectId)}
    >
      <MachineBadge machine={{ machineType: "TMX" }} size={32} />
      <b>{row.title}</b>
      <span>
        {row.facts.Location} · {fmt(row.quantity)} m³
      </span>
      <strong>
        {fmt(row.minutes)} {t("min")}
        {row.noPhoto ? " · " + t("no photo") : ""}
      </strong>
    </button>
  );
}
export function Board({ ctx, plantId }) {
  const { actor, scope, data, t } = ctx;
  const [date, set] = useState(data.day),
    [version, retry] = useLive(ctx);
  const board = useServerData(
    actor.userId,
    "rmc/board",
    scope,
    { plantId, date },
    version,
    true,
  );
  return (
    <section className="rmcBoard stack">
      <div className="heading">
        <h2>{t("Delivery board")}</h2>
        <label>
          {t("Date")}
          <input
            type="date"
            value={date}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      </div>
      {board.data ? (
        <div className="rmcLanes">
          {board.data.lanes.map((l) => (
            <section className="panel" key={l.label}>
              <h3>
                {t(l.label)} · {fmt(l.rows.length)}
              </h3>
              {l.rows.map((row) => (
                <TicketCard key={row.id} {...{ ctx, row }} />
              ))}
              {!l.rows.length && <small>{t("No loads")}</small>}
            </section>
          ))}
        </div>
      ) : (
        <State t={t} error={board.error} retry={retry} />
      )}
    </section>
  );
}
export function Scan({ ctx }) {
  const { scope, t, open } = ctx;
  const [visible, set] = useState(false);
  return (
    <div>
      <button onClick={() => set(!visible)}>{t("Scan · Photo")}</button>
      {visible && (
        <CodeScanner
          t={t}
          receive={async (code) => {
            const r = await api("rmc/tickets/by-code", {
              project: scope,
              query: { code: code.trim() },
            });
            set(false);
            open(r.id, {}, r.projectId);
          }}
        />
      )}
    </div>
  );
}
export function Receipt({ ctx, row: server }) {
  const [local, stage] = useState(null);
  const row = local && local.version > server.version ? local : server;
  const { actor, t, refresh } = ctx;
  const [values, set] = useState({
    accepted: String(row.quantity),
    returned: "0",
    wasted: "0",
    slump: "",
    cubes: "",
    temperature: "",
    reason: "",
  });
  const [photos, photo] = useState({}),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [reject, show] = useState(false),
    [queued, hold] = useState(false);
  const projectId = row.projectId,
    labels = [
      "Dispatched",
      "On the way",
      "At site",
      "Pouring",
      row.lane === 5 ? "Rejected" : "Received",
    ];
  async function send(kind) {
    wait(true);
    fail("");
    try {
      const complete = ["RECEIVED", "REJECTED"].includes(kind);
      if (
        complete &&
        (!photos["ticketPhoto"] ||
          !photos["pourPhoto"] ||
          !values.slump ||
          !values.cubes ||
          (reject && !values.reason.trim()))
      )
        throw Error("Enter slump, cubes, both photos and any rejection reason");
      if (complete) {
        const qtys = [
          values.slump,
          values.returned,
          values.wasted,
          ...(reject ? [] : [values.accepted]),
        ];
        if (
          !/^\d{1,3}$/.test(values.cubes) ||
          qtys.some((n) => !/^\d{1,6}(\.\d{1,3})?$/.test(n)) ||
          (!reject && Number(values.accepted) <= 0) ||
          Math.round(
            ((reject ? 0 : Number(values.accepted)) +
              Number(values.returned) +
              Number(values.wasted)) *
              1000,
          ) > Math.round(row.quantity * 1000)
        )
          throw Error("Check quantities, slump and cubes");
      }
      const action =
        kind === "RECEIVED"
          ? "receive"
          : kind === "REJECTED"
            ? "reject"
            : "events";
      const result = await write(
        ctx,
        url("tickets", row.id) + "/" + action,
        {
          ...(complete ? values : {}),
          projectId,
          kind,
          version: row.version,
          ticket: row.code,
          at: new Date().toISOString(),
        },
        "POST",
        complete ? photos : {},
        true,
      );
      if (result.queued) {
        if (complete || kind === "BACK" || navigator.onLine) hold(true);
        else
          stage({
            ...row,
            version: row.version + 1,
            lane: kind === "DEPARTED" ? 1 : kind === "UNLOAD_START" ? 3 : 2,
            unloaded: kind === "UNLOAD_END",
          });
      } else refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function button(kind, label) {
    return (
      <button
        className="primary"
        disabled={busy || queued}
        onClick={() => send(kind)}
      >
        {t(label)}
      </button>
    );
  }
  return (
    <section className="stack">
      {row.lane >= 0 && (
        <StepBar
          steps={labels.map(t)}
          current={row.unloaded && row.lane === 2 ? 3 : Math.min(row.lane, 4)}
        />
      )}
      {row.events.map((e) => (
        <small key={e.kind}>
          {t(e.kind)} · {e.name} ·{" "}
          {new Date(e.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
        </small>
      ))}
      {row.lane === 0 && row.approval && row.approval !== "APPROVED" && (
        <b>{t("Waiting for approval")}</b>
      )}
      {row.lane === 0 &&
        (!row.approval || row.approval === "APPROVED") &&
        row.dispatch &&
        button("DEPARTED", "Mark departed")}
      {row.lane >= 4 &&
        row.dispatch &&
        !row.back &&
        button("BACK", "Back at plant")}
      {row.receive && row.lane > 0 && row.lane < 4 && (
        <>
          <div className="chips">
            {row.lane === 1 && button("ARRIVED", "Mark arrival")}
            {row.lane === 2 &&
              !row.unloaded &&
              button("UNLOAD_START", "Start unloading")}
            {row.lane === 3 && button("UNLOAD_END", "Finish unloading")}
          </div>
          <div className="rmcGrid">
            {Object.entries({
              slump: "Slump (mm)",
              cubes: "Cubes cast",
              temperature: "Temperature (°C)",
              accepted: "Accepted (m³)",
              returned: "Returned (m³)",
              wasted: "Wasted (m³)",
              reason: "Rejection reason",
            })
              .filter(([k]) =>
                k === "reason" ? reject : k !== "accepted" || !reject,
              )
              .map(([k, label]) => (
                <label key={k}>
                  {t(label)}
                  <input
                    inputMode={k === "reason" ? "text" : "decimal"}
                    value={values[k]}
                    onChange={(e) => set({ ...values, [k]: e.target.value })}
                  />
                </label>
              ))}
          </div>
          {Number.isFinite(Number(values.accepted)) && (
            <b>
              {t("Rejected")} ·{" "}
              {fmt(
                reject ? row.quantity : row.quantity - Number(values.accepted),
              )}{" "}
              m³
            </b>
          )}
          <div className="rmcGrid">
            {["ticketPhoto", "pourPhoto"].map((k) => (
              <div key={k} className="rmcProof">
                <PhotoPicker
                  label={t(k === "ticketPhoto" ? "Ticket photo" : "Pour photo")}
                  language={actor.language}
                  context={{ projectId, purpose: "DELIVERY" }}
                  receive={(v) =>
                    photo((prev) => ({
                      ...prev,
                      [k]: { file: v.file, facts: v.facts },
                    }))
                  }
                />
                {photos[k] && (
                  <small role="status">
                    {t("Photo ready")} ·{" "}
                    {new Date(photos[k].facts.taken_at).toLocaleTimeString(
                      "en-IN",
                    )}{" "}
                    ·{" "}
                    {photos[k].facts.lat == null
                      ? t("GPS unavailable")
                      : [photos[k].facts.lat, photos[k].facts.lng]
                          .map((n) => (n / 1e6).toFixed(4))
                          .join(", ")}
                  </small>
                )}
              </div>
            ))}
          </div>
          <div className="chips">
            {reject
              ? button("REJECTED", "Confirm rejection")
              : button("RECEIVED", "Received")}
            <button onClick={() => show(!reject)}>
              {t(reject ? "Cancel" : "Reject")}
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert">
          {t(error)} <button onClick={refresh}>{t("Try again")}</button>
        </p>
      )}
      {row.photos && (
        <RecordFiles
          actor={actor}
          projectId={projectId}
          entityType="rmc_ticket"
          entityId={row.id}
          language={actor.language}
          canAttach={false}
        />
      )}
      <details>
        <summary>{t("Ticket QR")}</summary>
        <QRCodeSVG size={148} value={"rmc_ticket:" + row.id} />
      </details>
    </section>
  );
}
export function Trips({ ctx }) {
  const { actor, scope, t, data } = ctx;
  const [range, set] = useState({ from: data.day, to: data.day }),
    [version, retry] = useLive(ctx);
  const result = useServerData(
    actor.userId,
    "rmc/reports/mixer-trips",
    scope,
    range,
    version,
    true,
  );
  return (
    <section className="stack">
      <h2>{t("Transit mixer trips")}</h2>
      <div className="rmcGrid">
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input
              type="date"
              value={range[k]}
              onChange={(e) => set({ ...range, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {!result.data ? (
        <State t={t} retry={retry} error={result.error} />
      ) : !result.data.rows.length ? (
        <p>{t("No loads")}</p>
      ) : (
        <div className="rmcGrid">
          {result.data.rows.map((m) => (
            <article className="panel padBox" key={m.equipmentId}>
              <b>
                {m.truckNo} · {fmt(m.trips)} {t("trips")}
              </b>
              <div>
                {t("Average load")} · {fmt(m.loadMilli / 1000)} m³
              </div>
              <div>
                {t("Average turn")} ·{" "}
                {m.averageTurnMinutes == null
                  ? t("Awaiting return")
                  : fmt(m.averageTurnMinutes) + " " + t("min")}
              </div>
              {t("Rejected")} · {fmt(m.rejected)}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
