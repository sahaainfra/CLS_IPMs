import { useState, useEffect } from "react";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { api } from "../../platform/api/client";
import {
  pendingFiles,
  enqueue,
  ownerKey,
  discard,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
export const fmt = (n) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
export const url = (key, id) => "rmc/" + key + "/" + encodeURIComponent(id);
export function State({ error, retry, t }) {
  return error ? (
    <div>
      <ApiState t={t} error={error} />
      <button onClick={retry}>{t("Try again")}</button>
    </div>
  ) : (
    <div className="setupLoading" role="status">
      <div className="panel" />
      <div className="panel" />
    </div>
  );
}
export function Facts({ facts, t }) {
  return (
    <dl className="rmcFacts">
      {Object.entries(facts || {}).map(
        ([k, v]) =>
          v != null && (
            <div key={k}>
              <dt>{t(k)}</dt>
              <dd>{v}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
export function Output({ ctx, rows, single = false, extra = "" }) {
  const { actor, t, scope, page, query } = ctx;
  if (!rows.length) return null;
  const r = rows[0];
  return (
    <DownloadButtons
      t={t}
      report={() =>
        reportDocument({
          key: "rmc-" + page.key,
          chain: "plant",
          title: t(extra ? "Batch plan" : page.label),
          project: single ? r.projectId : scope === "all" ? "All" : scope,
          period:
            r.day ||
            new Date().toLocaleDateString("en-CA", {
              timeZone: "Asia/Kolkata",
            }),
          filters: single
            ? r.title
            : Object.values(query).join(" · ") || t("All"),
          query: single ? { id: r.id } : query,
          user: actor,
          approved: false,
          ...(single && r.docType ? { docType: r.docType, docId: r.id } : {}),
          columns: [
            ["projectId", "Project", 14],
            ["title", "Record", 26],
            ["meta", "Details", 32],
            ["state", "Status", 18],
            ["summary", "Measurements", 44],
          ].map(([key, label, width]) => ({ key, label: t(label), width })),
          rows: rows.map((row) => ({
            ...row,
            project: row.projectId,
            summary: Object.entries(row.facts || {})
              .filter(([, v]) => v != null)
              .map(([k, v]) => t(k) + " " + v)
              .join(" · "),
          })),
          totals: { projectId: t("Total"), title: fmt(rows.length) },
          notes: extra || t(page.label),
        })
      }
    />
  );
}
export async function write(
  ctx,
  path,
  body,
  method = "POST",
  photos = {},
  offline = false,
) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(ctx.actor),
    rmc: { path, body, method, photos },
  };
  if (!offline) return sendFile(item);
  if (navigator.onLine) {
    try {
      return await sendFile(item);
    } catch (e) {
      if (e.status && e.status < 500) {
        if (e.status !== 409) throw e;
        await enqueue({ ...item, blocked: true });
        return { queued: true };
      }
    }
  }
  await enqueue(item);
  return { queued: true };
}
export function Pending({ ctx }) {
  const { actor, scope, t, refresh } = ctx;
  const [items, set] = useState([]);
  useEffect(() => {
    let live = true;
    function load() {
      pendingFiles(actor).then((rows) => {
        if (live)
          set(
            rows.filter(
              (i) =>
                i.rmc && (scope === "all" || scope === i.rmc.body.projectId),
            ),
          );
      });
    }
    load();
    window.addEventListener("cls-file-queue", load);
    return () => {
      live = false;
      window.removeEventListener("cls-file-queue", load);
    };
  }, [actor.userId, scope]);
  return items.map((i) => <Conflict key={i.key} {...{ i, t, refresh }} />);
}
function Conflict({ i, t, refresh }) {
  const { body, path } = i.rmc,
    [current, set] = useState(null),
    [error, fail] = useState("");
  const ticket = path.includes("tickets/");
  async function compare() {
    try {
      const id = path.split("/")[2];
      if (id)
        set(
          await api(ticket ? "rmc/receipt/" + id : "rmc/requisitions/" + id, {
            project: body.projectId,
          }),
        );
    } catch (e) {
      fail(e.message);
    }
  }
  useEffect(() => {
    if (i.blocked) compare();
  }, [i.blocked]);
  async function retry() {
    const updated = {
      ...i,
      blocked: false,
      rmc: {
        ...i.rmc,
        body: { ...body, version: current?.version ?? body.version },
      },
    };
    try {
      await enqueue(updated);
      await syncItem(updated, sendFile);
      refresh();
    } catch (e) {
      fail(e.message);
      await compare();
    }
  }
  return (
    <article className="panel padBox stack" role="status">
      <b>
        {t(i.blocked ? "Compare before sending" : "Waiting to send")} ·{" "}
        {body.projectId}
      </b>
      <div>
        {t("On phone")} ·{" "}
        {[
          body.location || body.ticket,
          body.version && "v" + body.version,
          body.kind,
          body.reason,
          body.at,
          body.day,
          body.time,
          body.placement,
          body.quantity && body.quantity + " m³",
          body.wasted && t("Wasted") + " " + body.wasted + " m³",
          body.returned && t("Returned") + " " + body.returned + " m³",
          body.accepted && body.accepted + " m³",
          body.slump && body.slump + " mm",
          body.cubes && body.cubes + " " + t("Cubes"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
      {i.blocked && (
        <>
          {current && (
            <div>
              {t("On server")} · {current.title} · {current.state} · {t("v")}
              {current.version} · {current.meta}
              <Facts facts={current.facts} t={t} />
            </div>
          )}
          <div className="chips">
            <button
              onClick={async () => {
                await discard(i);
                refresh();
              }}
            >
              {t(current ? "Use server version" : "Discard")}
            </button>
            {(!current || (ticket ? current.lane < 4 : current.editable)) && (
              <button onClick={retry}>
                {t(current ? "Send phone version" : "Try again")}
              </button>
            )}
          </div>
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </article>
  );
}
