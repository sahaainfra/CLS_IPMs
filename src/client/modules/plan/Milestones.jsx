import { useState } from "react";
import { day } from "./home/homeConfig";
import { cash } from "../../../shared/rupees";
import { milestoneLink } from "../../../shared/milestoneLink";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { enqueue, ownerKey, syncItem } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";

export function LD({ ld }) {
  return (
    <>
      LD exposure{" "}
      {ld
        ? ld.units +
          " " +
          ld.unit +
          " × " +
          cash(ld.rate) +
          " = " +
          cash(ld.amount) +
          " (cap " +
          cash(ld.cap) +
          ")"
        : "—"}
    </>
  );
}
export function ScheduleSummary({ row }) {
  const s = row.summary;
  const delta = (v) =>
    v == null
      ? ""
      : v === 0
        ? " · On time"
        : " · " + Math.abs(v) + (v > 0 ? " days late" : " days early");
  return (
    <div className="planFacts panel padBox">
      <span>
        Data date <b>{day(row.dataDate)}</b>
      </span>
      <span>
        Forecast finish <b>{day(s.forecast)}</b>
      </span>
      <span>
        Contract <b>{day(s.contract)}</b>
        {delta(s.contractDelta)}
      </span>
      <span>
        Baseline <b>{day(s.baseline)}</b>
        {delta(s.baselineDelta)}
      </span>
      <span>
        Critical path <b>{s.criticalDays} days</b>
      </span>
      <span>
        Float to completion <b>{s.float} days</b>
      </span>
    </div>
  );
}
function Achieve({ g, m, actor, close, retry }) {
  const { data, error } = useServerData(
    true,
    "proj/projects/" + g.project + "/milestones",
  );
  const record = data?.rows.find((r) => r.id === m.recordId);
  const [message, say] = useState(""),
    [busy, set] = useState(false);
  async function save(e) {
    e.preventDefault();
    set(true);
    try {
      const body = {
        status: "ACHIEVED",
        version: record.version,
        actual: new FormData(e.currentTarget).get("actual"),
      };
      const item = {
        key: crypto.randomUUID(),
        owner: ownerKey(actor),
        milestone: { id: record.id, code: m.code, scope: g.project, body },
      };
      await enqueue(item);
      const { queued } = await syncItem(item, sendFile);
      if (queued) say("Waiting to send");
      else {
        close();
        retry();
      }
    } catch (err) {
      say(err.message);
    } finally {
      set(false);
    }
  }
  return (
    <Sheet label={"Mark achieved · " + m.code} close={close} busy={busy}>
      <p>{m.title}</p>
      {actor.permissions.includes("core.file.view") && (
        <RecordFiles
          actor={actor}
          projectId={g.project}
          entityType="proj_milestones"
          entityId={m.recordId}
          language={actor.language}
          kind="MILESTONE"
          addLabel="Photo"
        />
      )}
      <form className="stack" onSubmit={save}>
        <label>
          Achieved date
          <input type="date" name="actual" required />
        </label>
        {(message || error) && <p role="status">{message || error.message}</p>}
        <button
          className="primary"
          disabled={busy || !record || message === "Waiting to send"}
        >
          Mark achieved
        </button>
        <button type="button" onClick={close}>
          Close
        </button>
      </form>
    </Sheet>
  );
}
export function Milestones({ g, actor, retry, t, run }) {
  const [late, filter] = useState(false),
    [contract, limit] = useState(false),
    [chosen, show] = useState(null),
    [all, expand] = useState(false);
  const matches = (m) =>
    (!contract || m.contractual) && (!late || (m.delta > 0 && !m.achieved));
  const list = g.rows
    .flatMap((m) => [m, ...(m.children || [])])
    .filter(matches);
  function card(m) {
    const linked = milestoneLink(m, g.options);
    return (
      <article
        key={m.id}
        className={
          "panel padBox stack milestoneRow" + (m.micro ? " subNode" : "")
        }
      >
        <div className="chips">
          <b>
            {m.code} · {m.title}
          </b>
          {m.contractual && <span className="status">Contractual</span>}
          {m.paymentLinked && <span className="status">Payment-linked</span>}
          {m.unlinked && <span className="status">{m.unlinked}</span>}
        </div>
        <div className="planFacts">
          {["Contract", "Baseline", "Forecast", "Achieved"].map((k) => (
            <span key={k}>
              {k} <b>{day(m[k.toLowerCase()])}</b>
            </span>
          ))}
        </div>
        <div className="chips">
          <strong
            className={m.delta > 0 && !m.achieved ? "latePlan" : "goodPlan"}
          >
            {m.status}
          </strong>
          {m.paymentLinked && (
            <>Value {m.value == null ? "—" : cash(m.value)}</>
          )}
        </div>
        {m.payment != null && (
          <b>
            Payment of {cash(m.payment)} moves from{" "}
            {day(m.contract).replace(/ \d{4}$/, "")} to {day(m.forecast)}
          </b>
        )}
        {m.ld && (
          <b>
            <LD ld={m.ld} />
          </b>
        )}
        {g.canAchieve && m.recordId && !m.achieved && !m.closed && (
          <button onClick={() => show(m)}>
            {t("Mark achieved with photos")}
          </button>
        )}
        {g.editable && g.state === "DRAFT" && g.canLink && m.activityId && (
          <label>
            Link project milestone
            <select
              defaultValue={linked?.id || ""}
              onChange={(e) =>
                run("activities/" + m.activityId + "/milestone", {
                  version: m.version,
                  projectMilestoneId: e.target.value,
                })
              }
            >
              <option disabled value="">
                Choose milestone
              </option>
              {g.options.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </article>
    );
  }
  const stages = list.filter((m) => m.code.startsWith("S-"));
  return (
    <>
      <div className="chips">
        <button aria-pressed={contract} onClick={() => limit(!contract)}>
          {t("Contractual only")}
        </button>
        <button aria-pressed={late} onClick={() => filter(!late)}>
          {t("Late only")}
        </button>
        <span>{list.length} milestones</span>
      </div>
      {list.filter((m) => !m.code.startsWith("S-")).map(card)}
      {!!stages.length && (
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>Billing stages · {stages.length}</summary>
          {all && stages.map(card)}
        </details>
      )}
      {!list.length && <p>No matching milestones</p>}
      {chosen && (
        <Achieve {...{ g, actor, retry }} m={chosen} close={() => show(null)} />
      )}
    </>
  );
}
