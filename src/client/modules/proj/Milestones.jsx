import { useEffect, useState } from "react";
import {
  discard,
  enqueue,
  ownerKey,
  pendingFiles,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkList } from "../../platform/workdesk/WorkList";
import { RecordFiles, Sheet } from "../../platform/workdesk/RecordFiles";
import { fmtDate, Pending } from "../est/common";
import { cash, Input, Tick } from "./Inputs";
import { difference, plus, absent, share } from "./contractTerms";
import "./milestones.css";

const format = (n) => (n == null ? "—" : cash(n));
const names = [
  "All",
  "Contractual",
  "Payment-linked",
  "Late",
  "At risk",
  "Due in 30 days",
  "Achieved",
  "Micro",
];
const rules = {
  All: () => true,
  Contractual: (m) => m.contractual,
  "Payment-linked": (m) => m.paymentLinked,
  Late: (m) => m.status === "Late",
  "At risk": (m) => m.status === "At risk",
  "Due in 30 days": (m) => m.due30,
  Achieved: (m) => !!m.actual,
  Micro: (m) => m.micro,
  "Late or at risk": (m) => ["Late", "At risk"].includes(m.status),
  "Still held": (m) => m.money.heldPaise > 0,
};
const timing = (m, t) =>
  m.lateDays
    ? m.lateDays + " " + t(m.lateDays === 1 ? "day late" : "days late")
    : m.earlyDays
      ? m.earlyDays + " " + t(m.earlyDays === 1 ? "day early" : "days early")
      : m.actual
        ? t("On time")
        : m.status === "Waived"
          ? ""
          : m.left + " " + t("days left");
function Basis({ m, t }) {
  const value = m.basis === "VALUE_SHARE";
  return (
    <span className="msLine">
      {value ? (
        <b>
          {m.target?.includes("contract value")
            ? m.target
            : m.plannedPct + "% " + t("of contract value")}{" "}
          = {format(m.plannedPaise)}
        </b>
      ) : m.basis === "DELIVERABLE" && m.target !== m.name ? (
        m.target
      ) : null}
      {m.months > 0 ? (
        <span>
          {m.months} {t("months")}
        </span>
      ) : m.basis === "TIME" ? (
        <span>
          {m.timeFromStartDays} {t("days from start")}
        </span>
      ) : !value && m.target === m.name ? (
        <span>{t("Deliverable")}</span>
      ) : null}
    </span>
  );
}
function Hold({ m, t }) {
  return m.withheldPct === absent ? (
    <span>
      {t("Withheld")} · {t(absent)}
    </span>
  ) : (
    <span className={m.toWithholdPaise ? "msAlert" : ""}>
      {t(
        m.toWithholdPaise
          ? "To withhold"
          : m.money.heldPaise > 0
            ? "Withheld"
            : "Withheld if missed",
      )}{" "}
      ·{" "}
      {Number(m.withheldPct).toFixed(2)} % ={" "}
      {format(m.toWithholdPaise || m.withheldPaise)}{" "}
      {m.toWithholdPaise ? t("from the next bill") : ""}
    </span>
  );
}
function Exposure({ c, ld, t }) {
  if (!c.ldSummary) return null;
  return (
    <div className="msExposure stack">
      <strong>{t("LD exposure")}</strong>
      <span>{c.ldSummary}</span>
      {ld && (
        <>
          <span>
            {t("About")} {cash(ld.ratePaise)}{" "}
            {t(ld.unit === "day" ? "a day" : "a week")} · {t("Cap")}{" "}
            {cash(ld.capPaise)}
          </span>
          <small>{t("Estimate from the contract text")}</small>
        </>
      )}
    </div>
  );
}
function Stage({ m, t }) {
  if (!m.paymentLinked) return null;
  return (
    <span className="msLine">
      {m.stage && (
        <span>
          {t("Stage")} {m.stage.code} {m.stage.name} · {m.stage.weight} %
        </span>
      )}
      <span>
        {t("Pays")} · {format(m.paysPaise)}{" "}
        {m.paysPaise == null ? t("Amount not set yet") : ""}
      </span>
    </span>
  );
}
function Timeline({ data, c, t, open }) {
  const first = c.loaDate || c.start;
  const min = first < data.today ? first : data.today,
    max = data.completion > data.today ? data.completion : data.today;
  const days = Math.max(1, difference(min, max));
  const pos = (d) => (100 * difference(min, d)) / days + "%";
  const next = data.rows
    .filter((m) => !m.actual && m.left >= 0 && m.status !== "Waived")
    .slice(0, 3);
  const points = [
    ...(c.loaDate ? [{ code: "LOA", planned: c.loaDate }] : []),
    { code: t("Start"), planned: c.start },
    ...data.rows,
    { code: t("Completion"), planned: data.completion },
  ];
  // Keep dots on the date scale, using separate lanes for nearby labels.
  const tracks = [];
  const positioned = points.map((m) => {
    const fraction = difference(min, m.planned) / days;
    let lane = tracks.findIndex((x) => fraction - x > 0.15);
    if (lane < 0) lane = tracks.length;
    tracks[lane] = fraction;
    return { m, lane, offset: lane * 4.6 + "rem" };
  });
  return (
    <>
      <div className="msNext">
        <strong>{t("Next milestones")}</strong>
        <div>
          {next.length
            ? next.map((m) => (
                <button key={m.id} onClick={() => open(m)}>
                  <b>{m.code}</b>
                  <span>{fmtDate(m.planned)}</span>
                  <small>{t(m.status)}</small>
                </button>
              ))
            : t("No upcoming milestones")}
        </div>
      </div>
      <section className="msStrip panel padBox">
        <div className="msLine">
          <strong>{t("Timeline")}</strong>
          <span>
            {t("Today")} · {fmtDate(data.today)}
          </span>
        </div>
        <div className="msTrack">
          <span className="msToday" style={{ left: pos(data.today) }} />
          {positioned.map(
            ({ m, lane, offset }) =>
              lane > 0 && (
                <span
                  key={m.id || m.code}
                  className="msLeader"
                  style={{ left: pos(m.planned), height: offset }}
                />
              ),
          )}
          {positioned.map(({ m, offset }) => {
            const content = (
              <>
                <b>{m.code}</b>
                <small>{fmtDate(m.planned)}</small>
                {m.status && <small>{t(m.status)}</small>}
              </>
            );
            const props = {
              className: "msPoint",
              style: { left: pos(m.planned), top: offset },
              "data-state": m.status,
            };
            return m.id ? (
              <button key={m.id} {...props} onClick={() => open(m)}>
                {content}
              </button>
            ) : (
              <span key={m.code} {...props}>
                {content}
              </span>
            );
          })}
          <div style={{ height: tracks.length * 4.6 + "rem" }} />
        </div>
      </section>
    </>
  );
}
function Facts({ m, c, t }) {
  return (
    <>
      <span>
        {t(m.status)} · {timing(m, t)}
      </span>
      <Basis {...{ m, t }} />
      <div className="msFacts">
        {[
          [t("Target"), fmtDate(m.planned), m.plannedPaise],
          [t("Actual"), fmtDate(m.actual) || "—", m.actualPaise],
          [t("Difference"), timing(m, t), m.variancePaise],
        ].map(([key, label, value]) => (
          <span key={key}>
            <small>{key}</small>
            <b>{label}</b>
            {format(value)}
          </span>
        ))}
      </div>
      <Hold {...{ m, t }} />
      {m.contractual && m.release && <span>{m.release}</span>}
      <Stage {...{ m, t }} />
      <span>
        {t("Withheld in bills")} ·{" "}
        {m.bills.length ? format(m.money.withheldPaise) : "—"}
      </span>
      {!m.bills.length ? (
        <small>
          {t(
            "No linked deduction. Record the bill number and amount in the note.",
          )}
        </small>
      ) : (
        m.bills.map((r) => (
          <span key={r.bill}>
            {r.bill} · {fmtDate(r.on)} · {r.reason} ·{" "}
            {t(r.releasedPaise ? "Released" : "Withheld")}{" "}
            {cash(r.releasedPaise || r.withheldPaise)}
          </span>
        ))
      )}
      {m.lateDays > 0 && m.contractual && <Exposure {...{ c, t, ld: m.ld }} />}
      {m.history.length > 0 && <strong>{t("Target history")}</strong>}
      {m.history.map((h) => (
        <span key={h.at}>
          {fmtDate(h.from)} → {fmtDate(h.to)} · {h.reason} · {h.by} ·{" "}
          {fmtDate(h.at)}
        </span>
      ))}
      {m.note && (
        <p>
          {t("Note")} · {m.note}
        </p>
      )}
    </>
  );
}
const add = "Add milestone",
  usual = "Add the usual milestones",
  micro = "Make the fortnight list",
  mark = "Mark achieved",
  move = "Move date",
  waive = "Waive",
  remove = "Delete milestone",
  note = "Edit note",
  detail = "Details";
function Editor({ mode, m, data, c, t, actor, scope, close, done, proposals }) {
  const [action, set] = useState(mode),
    [draft, edit] = useState({
      days: "",
      amount: "",
      plannedPct: "",
      paysPct: "",
      pays: "",
      stageCode: "",
      valueSource: "WORK",
      release: "",
      target: "",
      paymentLinked: false,
      contractual: false,
      withheldPct: "",
      reason: "",
      basis: "TIME",
      actual: data.today,
      note: m?.note || "",
      planned: m?.planned || "",
    }),
    [entries, change] = useState(proposals),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const path = "proj/projects/" + scope + "/milestones";
  const field = (key, label, type = "text", choices = null) => (
    <Input
      {...{ label, type, choices }}
      name={key}
      value={draft[key]}
      set={(v) => edit({ ...draft, [key]: v })}
    />
  );
  const toggle = (key, label) => (
    <Tick
      label={label}
      value={draft[key]}
      set={(v) => edit({ ...draft, [key]: v })}
    />
  );
  const creating = action === add;
  const saving = action !== detail;
  const closed = m && (m.actual || m.status === "Waived");
  const proof = m && data.files && [detail, mark].includes(action) && (
    <RecordFiles
      {...{
        actor,
        projectId: scope,
        entityType: "proj_milestones",
        entityId: m.id,
        language: actor.language,
        kind: "MILESTONE",
        canAttach: data.canAttach,
        addLabel: t("Add photo proof"),
      }}
    />
  );
  const reason = [move, waive].includes(action);
  async function save() {
    wait(true);
    fail("");
    try {
      let url = m ? "proj/milestones/" + m.id : path;
      let method = m ? "PATCH" : "POST";
      let body;
      if (action === usual) {
        url += "/usual";
        body = {};
      }
      if (action === micro) {
        url += "/micro";
        body = { rows: entries };
      }
      if (creating) {
        const fields = { ...draft, actual: undefined, note: undefined };
        body = {
          ...fields,
          planned: draft.planned || plus(c.start, 0, Number(draft.days)),
          paysPct:
            draft.paymentLinked && draft.paysPct
              ? Number(draft.paysPct)
              : undefined,
          paysPaise:
            draft.paymentLinked && draft.pays
              ? Math.round(Number(draft.pays) * 100)
              : undefined,
          stageCode: draft.paymentLinked ? draft.stageCode : undefined,
          target: draft.basis === "DELIVERABLE" ? draft.target : undefined,
          valueSource:
            draft.basis === "VALUE_SHARE" ? draft.valueSource : "WORK",
          plannedPct:
            draft.basis === "VALUE_SHARE" ? draft.plannedPct : undefined,
          withheldPct: (draft.contractual && draft.withheldPct) || absent,
          release: draft.contractual ? draft.release : undefined,
          plannedPaise:
            draft.basis !== "VALUE_SHARE" && draft.amount
              ? Math.round(Number(draft.amount) * 100)
              : null,
        };
        if (!draft.planned && !draft.days)
          throw Error("Enter a target date or days from start");
      }
      if (m) {
        body = { version: m.version };
        if (reason && !draft.reason?.trim()) throw Error("Enter a reason");
        if (action === mark)
          Object.assign(body, {
            actual: draft.actual,
            status: "ACHIEVED",
            note: draft.note,
          });
        if (action === move)
          Object.assign(body, { planned: draft.planned, reason: draft.reason });
        if (action === waive)
          Object.assign(body, { status: "WAIVED", reason: draft.reason });
        if (action === remove) method = "DELETE";
        if (action === note) Object.assign(body, { note: draft.note });
      }
      if (action === mark) {
        const item = {
          key: crypto.randomUUID(),
          owner: ownerKey(actor),
          milestone: { id: m.id, code: m.code, scope, body },
        };
        await enqueue(item);
        try {
          const { queued } = await syncItem(item, sendFile);
          done(t(queued ? "Waiting to send" : "Saved"), queued);
        } catch (e) {
          await discard(item);
          throw e;
        }
        return;
      }
      const result = await api(url, { method, body });
      done(
        action === usual || action === micro
          ? t("Added") + " · " + result.rows.length
          : t("Saved"),
      );
    } catch (err) {
      fail(err.message);
      wait(false);
    }
  }
  return (
    <Sheet
      label={m ? m.code + " · " + m.name : t(action)}
      close={close}
      busy={busy}
    >
      <div className="stack msDialog">
        {m && action === detail && (
          <>
            {data.canManage && (
              <div className="msLine">
                {(!closed
                  ? [
                      mark,
                      move,
                      waive,
                      ...(!m.paymentLinked && !m.contractual ? [remove] : []),
                    ]
                  : []
                )
                  .concat(note)
                  .map((k) => (
                    <button
                      key={k}
                      className={k === mark ? "primary" : ""}
                      onClick={() => set(k)}
                    >
                      {t(k)}
                    </button>
                  ))}
              </div>
            )}
            <Facts {...{ m, c, t }} />
          </>
        )}
        {saving && m && <h3>{t(action)}</h3>}
        {action === mark && field("actual", "Actual date", "date")}
        {[mark, note].includes(action) && (
          <label>
            {t("Note")}
            <textarea
              maxLength={1000}
              value={draft.note}
              onChange={(e) => edit({ ...draft, note: e.target.value })}
            />
          </label>
        )}
        {action === move && (
          <>
            {m.contractual && (
              <p className="projWarn">
                {t("Contract dates require an approved extension of time")}
              </p>
            )}
            {field("planned", "New target date", "date")}
          </>
        )}
        {reason && field("reason", "Reason")}
        {action === waive && <p>{t("Waive this milestone?")}</p>}
        {action === remove && <p>{t("Delete this site milestone?")}</p>}
        {creating && (
          <>
            {field("code", "Milestone code")}
            {field("name", "Name")}
            {field("basis", "Basis", "text", [
              ["TIME", "Time from start"],
              ["VALUE_SHARE", "Share of contract value"],
              ["DELIVERABLE", "Deliverable"],
            ])}
            {draft.basis === "VALUE_SHARE"
              ? field("plannedPct", "Share (%)", "number")
              : field("amount", "Planned value (₹)", "number")}
            {draft.basis === "DELIVERABLE" && field("target", "Deliverable")}
            {field("days", "Days from start", "number")}
            {draft.days && (
              <small>{fmtDate(plus(c.start, 0, Number(draft.days)))}</small>
            )}
            {field("planned", "Target date", "date")}
            {toggle("contractual", "Contractual")}
            {toggle("paymentLinked", "Payment-linked")}
            {draft.paymentLinked && data.canBill && (
              <>
                {!draft.pays && field("paysPct", "Pays (%)", "number")}
                {!draft.paysPct && field("pays", "Pays (₹)", "number")}
              </>
            )}
            {draft.paymentLinked &&
              data.stages.length > 0 &&
              field(
                "stageCode",
                "Payment stage",
                "text",
                data.stages.map((r) => [r.item, r.item + " · " + r.Name]),
              )}
            {draft.basis === "VALUE_SHARE" &&
              data.canBill &&
              field("valueSource", "Value basis", "text", [
                ["WORK", "Work done"],
                ["BILLED", "Billed"],
              ])}
            {draft.contractual && (
              <>
                {field("withheldPct", "Withheld (%)", "number")}
                {draft.withheldPct && (
                  <small>
                    {format(share(c.valuePaise, draft.withheldPct))}
                  </small>
                )}
                {field("release", "Release rule")}
              </>
            )}
          </>
        )}
        {action === micro &&
          (!entries.length ? (
            <p>{t("No upcoming milestones")}</p>
          ) : (
            entries.map((r, i) => (
              <Input
                key={r.code}
                label={r.code + " · " + fmtDate(r.planned)}
                value={r.name}
                set={(name) =>
                  change(
                    entries.map((row, j) => (j === i ? { ...row, name } : row)),
                  )
                }
              />
            ))
          ))}
        {action === usual && (
          <p>{t("Only unused milestone codes will be added.")}</p>
        )}
        {proof}
        {error && <p role="alert">{t(error)}</p>}
        <div className="msLine msButtons">
          <button disabled={busy} onClick={close}>
            {t(saving ? "Cancel" : "Close")}
          </button>
          {saving && (
            <button
              className="primary"
              disabled={busy || (action === micro && !entries.length)}
              onClick={save}
            >
              {t(
                action === remove
                  ? "Confirm delete"
                  : action === waive
                    ? "Confirm waiver"
                    : "Save",
              )}
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
export default function Milestones({ actor, p, t, query, refresh }) {
  const scope = p.id,
    c = p.contract,
    path = "proj/projects/" + scope + "/milestones";
  const initial =
    { attention: "Late or at risk", held: "Still held" }[query] || "All";
  const [chip, filter] = useState(initial),
    [modal, show] = useState(null),
    [message, notice] = useState(""),
    [rev, load] = useState(0);
  const [queue, queued] = useState([]);
  useEffect(() => {
    let active = true;
    const update = () =>
      pendingFiles(actor)
        .then((items) => {
          if (active) queued(items.filter((i) => i.milestone?.scope === scope));
        })
        .catch(() => {});
    update();
    window.addEventListener("cls-file-queue", update);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", update);
    };
  }, [actor, scope]);
  useEffect(() => {
    if (!queue.length) return;
    const synced = () => {
      notice("");
      load((n) => n + 1);
    };
    window.addEventListener("cls-files-synced", synced);
    return () => window.removeEventListener("cls-files-synced", synced);
  }, [queue]);
  const { data, error } = useServerData(true, path, "", undefined, String(rev));
  const tower = useServerData(
    !!data?.canBill,
    "bill/control-tower",
    scope,
    undefined,
    String(rev),
  );
  if (!data) return <Pending {...{ t, error }} reload={() => load(rev + 1)} />;
  const chips = initial === "All" ? names : [initial, ...names];
  const summary = data.totals;
  const open = (m) => show({ mode: detail, m });
  const addList = async (k) => {
    if (k !== micro) {
      show({ mode: k });
      return;
    }
    try {
      const proposed = await api(path + "/micro", {
        method: "POST",
        body: { preview: true },
      });
      show({ mode: k, proposals: proposed.rows });
    } catch (e) {
      notice(t(e.message));
    }
  };
  const visible = data.rows.filter(rules[chip]);
  const dashboard = {
    projects: [{ code: scope, name: p.basics.name }],
    chips: chips.map((k) => ({
      key: k.toLowerCase(),
      count: data.rows.filter(rules[k]).length,
    })),
  };
  const items = visible.map((m) => ({
    id: m.id,
    project: scope,
    status:
      m.status === "Achieved"
        ? "Done"
        : m.status === "Late"
          ? "Late"
          : "Progress",
    label: t(m.status),
    date: timing(m, t),
    title: m.code + " · " + m.name,
    meta: (
      <span className="msRow">
        <Basis {...{ m, t }} />
        <span>
          {t("Target")} <b>{fmtDate(m.planned)}</b> · {t("Actual")}{" "}
          <b>{fmtDate(m.actual) || "—"}</b>
        </span>
        {(m.plannedPaise != null || m.actualPaise != null) && (
          <span>
            {t("Planned value")} · {format(m.plannedPaise)}　{t("Value done")} ·{" "}
            {format(m.actualPaise)}　{t("Difference")} ·{" "}
            {format(m.variancePaise)}
          </span>
        )}
        {m.gap && (
          <span className="msRisk">
            {t("Needs")} {m.gap.needs} %, {t("at")} {m.gap.at} %
          </span>
        )}
        {m.withheldPct !== absent && <Hold {...{ m, t }} />}
        {(m.toWithholdPaise > 0 || m.bills.length > 0) && (
          <span>
            {m.release && m.release + " · "}
            {t("Withheld in bills")} ·{" "}
            {m.bills.length ? format(m.money.withheldPaise) : "—"}
          </span>
        )}
        <Stage {...{ m, t }} />
        <span className="msLine">
          {[
            m.contractual && "Contractual",
            m.paymentLinked && "Payment-linked",
            m.micro && "Micro",
          ]
            .filter(Boolean)
            .map((tag) => (
              <span key={tag} className="msTag">
                {t(tag)}
              </span>
            ))}
        </span>
      </span>
    ),
  }));
  return (
    <div className="msRegister stack">
      <div className="msLine">
        <h2>
          {t("Milestones")} · {data.rows.length}
        </h2>
        <span>
          {t("Work done")} {data.workPct}%
        </span>
        {tower.data && (
          <span>
            {t("Billed")}{" "}
            {tower.data.billedPct == null ? "—" : tower.data.billedPct + "%"} ·{" "}
            {format(tower.data.billedPaise)}
          </span>
        )}
        {tower.error && (
          <button onClick={() => load(rev + 1)}>{t("Try again")}</button>
        )}
      </div>
      <div className="msFacts">
        {[
          ["Withheld so far", summary.withheldPaise],
          ["Released", summary.releasedPaise],
          ["Still held", summary.heldPaise],
        ].map(([k, n]) => (
          <span key={k}>
            <small>{t(k)}</small>
            <b>{cash(n)}</b>
          </span>
        ))}
      </div>
      {data.canManage && (
        <div className="msActions">
          {[add, usual, micro].map((k) => (
            <button
              className={k === add ? "primary" : ""}
              key={k}
              onClick={() => addList(k)}
            >
              {t(k)}
            </button>
          ))}
        </div>
      )}
      {message && !queue.length && <p role="status">{message}</p>}
      {queue.map((item) => {
        const m = data.rows.find((r) => r.id === item.milestone.id);
        return (
          <article key={item.key} className="panel padBox stack">
            <strong>
              {item.milestone.code} ·{" "}
              {t(item.blocked ? "Check latest version" : "Waiting to send")}
            </strong>
            <span>
              {t("On phone")} · {fmtDate(item.milestone.body.actual)} ·{" "}
              {item.milestone.body.note}
            </span>
            {item.blocked && (
              <>
                <span>
                  {t("On server")} ·{" "}
                  {m
                    ? t(m.status) +
                      " · " +
                      fmtDate(m.actual || m.planned) +
                      " · " +
                      m.note
                    : t("No matching records")}
                </span>
                <button onClick={() => discard(item)}>{t("Discard")}</button>
              </>
            )}
            {!item.blocked && (
              <button onClick={() => syncItem(item, sendFile).catch(() => {})}>
                {t("Try again")}
              </button>
            )}
          </article>
        );
      })}
      {chip === "Micro" && (
        <div className="panel padBox stack">
          <b>
            {t("Kept")} {data.micro.kept} {t("of")}{" "}
            {data.micro.kept + data.micro.missed} · {t("Late")}{" "}
            {data.micro.missed}
          </b>
          <span>{data.micro.penalty}</span>
        </div>
      )}
      <WorkList
        {...{ t, dashboard, chip, filter }}
        selected={modal?.m?.id}
        detail={null}
        chipOptions={chips}
        rows={items}
        filtered
        groupSummary={() => visible.length + " " + t("Milestones")}
        select={(id) => open(visible.find((r) => r.id === id))}
      />
      <Timeline {...{ data, c, t, open }} />
      <section className="panel padBox stack">
        <strong>
          {t("Completion")} · {fmtDate(data.completion)}
        </strong>
        <Exposure {...{ c, t, ld: data.ld }} />
      </section>
      {modal && (
        <Editor
          {...modal}
          {...{ actor, data, scope, c, t }}
          close={() => show(null)}
          done={(msg, pending = false) => {
            show(null);
            notice(msg);
            if (!pending) refresh();
          }}
        />
      )}
    </div>
  );
}
