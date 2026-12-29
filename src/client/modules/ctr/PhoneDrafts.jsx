import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { api } from "../../platform/api/client";
import {
  discard,
  enqueue,
  pendingFiles,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { money } from "./OrderList";
import "./closing.css";
import "./debitNotes.css";
import "./phoneDrafts.css";
// The sheets and notes that were written without signal and wait on this phone.
export function usePhoneDrafts(actor, root = "") {
  const [rows, set] = useState([]);
  useEffect(() => {
    let active = true;
    const read = () =>
      pendingFiles(actor)
        .then(
          (all) =>
            active && set(all.filter((x) => x.jms?.path.startsWith(root))),
        )
        .catch(() => {});
    read();
    window.addEventListener("cls-file-queue", read);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", read);
    };
  }, [actor, root]);
  return rows;
}
const units = (milli) => (milli / 1000).toFixed(3);
/** @type {Record<string, [string, ((v: number) => string)?]>} */
const facts = {
  day: ["Date"],
  words: ["What happened"],
  item: ["Item"],
  quantityMilli: ["Quantity", units],
  people: ["People"],
  daysMilli: ["Days", units],
  daysLate: ["Days late"],
  ratePaise: ["Rate", money],
  costPaise: ["Amount", money],
  amountPaise: ["Amount", money],
  from: ["From"],
  to: ["To"],
  reason: ["Reason"],
};
// The drawings of a sheet on this phone. One that was written without signal
// may have none yet: the server attaches those of the work.
const drawingsOf = ({ drawing, drawingRevision, lines }) =>
  lines.some((l) => l.drawingRefs)
    ? [
        ...new Set(
          lines.flatMap((l) =>
            (l.drawingRefs ?? []).map((x) => x.drawingNo + " Rev " + x.revision),
          ),
        ),
      ].join(", ")
    : drawing && [drawing, drawingRevision].filter(Boolean).join(" · ");
// The two versions as rows of [label, on this phone, on the server].
async function versions({ jms }, now, t, dates) {
  const mine = jms.body;
  if (!jms.path.includes("measurements")) {
    const phone = { ...mine, ...mine.working },
      server = { ...now, ...now.input };
    return Object.entries(facts)
      .filter(([k]) => phone[k] != null || server[k] != null)
      .map(([k, [label, show]]) => {
        const text = (v) =>
          v == null || v === ""
            ? "—"
            : /^\d{4}-\d\d-\d\d$/.test(v)
              ? dates(v)
              : show
                ? show(v)
                : String(v);
        return [t(label), text(phone[k]), text(server[k])];
      });
  }
  const written = new Map(mine.lines.map((l) => [l.itemId, l])),
    saved = new Map(now.lines.map((l) => [l.work_order_item_id, l]));
  const lines = [];
  for (const id of new Set([...saved.keys(), ...written.keys()])) {
    const l = written.get(id),
      s = saved.get(id);
    const counted =
      l &&
      (await api("ctr/measurements/preview", {
        method: "POST",
        body: { ...l, projectId: mine.projectId, id: now.id },
      }).catch(() => null));
    const unit = s ? " " + s.unit : "";
    lines.push([
      s?.description ?? t("New item"),
      !l ? "—" : counted?.qty == null ? "?" : units(counted.qty) + unit,
      s ? units(s.quantity_milli) + unit : "—",
    ]);
  }
  return [
    [t("Location"), mine.location, now.location],
    [
      t("Period"),
      dates(mine.from) + " – " + dates(mine.to),
      dates(now.measured_from) + " – " + dates(now.measured_to),
    ],
    [t("Drawing number"), drawingsOf(mine) ?? now.drawingText, now.drawingText],
    ...lines,
  ];
}
// The same sheet with the revisions in force, where a later one came meanwhile.
async function withCurrent(body) {
  const refs = body.lines.flatMap((l) => l.drawingRefs ?? []),
    states = await api("engg/drawing-refs/state", {
      query: { revisions: [...new Set(refs.map((x) => x.revisionId))].join() },
    }),
    now = new Map(states.map((x) => [x.revisionId, x]));
  const current = (x) => {
    const s = now.get(x.revisionId);
    return s?.inForceId
      ? { ...x, revisionId: s.inForceId, revision: s.inForce }
      : x;
  };
  return {
    ...body,
    lines: body.lines.map((l) => ({
      ...l,
      drawingRefs: l.drawingRefs?.map(current),
    })),
  };
}
function Draft({ item, t, dates, refresh }) {
  const { jms, blocked } = item,
    // The server refused an older drawing: the person may take the one in force.
    old = Object.keys(item.fields ?? {}).some((k) => k.startsWith("drawingRefs")),
    id = jms.path.split("/")[2],
    [now, read] = useState(null),
    [rows, compare] = useState([]),
    [busy, lock] = useState(false),
    [problem, say] = useState("");
  useEffect(() => {
    if (!blocked || !id) return;
    let active = true;
    api(jms.path)
      .then(async (d) => {
        const list = await versions(item, d, t, dates);
        if (active) {
          compare(list);
          read(d);
        }
      })
      // Without signal the reason of the refusal stays on the card.
      .catch((e) => active && e.status && say(e.message));
    return () => {
      active = false;
    };
  }, [blocked, id]);
  const act = (run) => async () => {
    lock(true);
    say("");
    try {
      await run();
      refresh();
    } catch (e) {
      say(e.message);
      lock(false);
    }
  };
  // The version of the phone goes over the version that the person now sees. It
  // is a new request, so the server does not take it for the one it refused.
  const send = act(async () => {
    const body = old ? await withCurrent(jms.body) : jms.body;
    const next = {
      ...item,
      key: crypto.randomUUID(),
      blocked: false,
      jms: {
        ...jms,
        body: {
          ...body,
          ...(now && { version: now.version }),
          ...(now?.order_revision != null && { revision: now.order_revision }),
        },
      },
    };
    await enqueue(next);
    await discard(item);
    await syncItem(next, sendFile);
  });
  const open = now && ["DRAFT", "NOT_AGREED"].includes(now.state),
    name = now?.reference ?? jms.body.location ?? jms.body.words;
  return (
    <div className="phoneDraft" role="status" data-draft={jms.path}>
      <p>
        <b>{t(blocked && id ? "Compare before sending" : "Waiting to send")}</b>
        <small>{name}</small>
      </p>
      {rows.length > 0 && (
        <dl>
          <div className="draftHead">
            <span>{t("On phone")}</span>
            <span>{t("On server")}</span>
          </div>
          {rows.map(([label, phone, server], n) => (
            <div key={n} data-differs={phone !== server || undefined}>
              <dt>{label}</dt>
              <dd>{phone || "—"}</dd>
              <dd>{server || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      {blocked && !now && (problem || item.words) && (
        <p className="noteError">{t(problem || item.words)}</p>
      )}
      {now && problem && <p className="noteError">{t(problem)}</p>}
      {blocked && (
        <div className="noteActs">
          <button
            type="button"
            disabled={busy}
            onClick={act(() => discard(item))}
          >
            {t(now ? "Use server version" : "Discard")}
          </button>
          {(!now || open) && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={send}
            >
              {t(
                old
                  ? "Use the drawings in force"
                  : now
                    ? "Send phone version"
                    : "Try again",
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
// `stopped` keeps only what the server refused.
export function PhoneDrafts({
  actor,
  root = "ctr/",
  project = "",
  stopped = false,
  t,
  dates,
  refresh,
}) {
  const rows = usePhoneDrafts(actor, root).filter(
    ({ jms, blocked }) =>
      (!stopped || blocked) &&
      (!project ||
        project === "all" ||
        !jms.body.projectId ||
        jms.body.projectId === project),
  );
  return (
    rows.length > 0 && (
      <section className="noteCard">
        <DeskSection
          title={t("On phone")}
          icon={Smartphone}
          count={rows.length}
        >
          {rows.map((item) => (
            <Draft key={item.key} {...{ item, t, dates, refresh }} />
          ))}
        </DeskSection>
      </section>
    )
  );
}
