import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePlanText } from "./text";
import { useState } from "react";
import { Camera } from "lucide-react";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { day } from "./home/homeConfig";
import { cash } from "../../../shared/rupees";
import { milestoneLink } from "../../../shared/milestoneLink";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { enqueue, ownerKey, syncItem } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";

export function LD({ ld }) {
  const t = usePlanText();
  return (
    <>
      {t("LD exposure")}{" "}
      {ld
        ? ld.units +
          " " +
          t(ld.unit) +
          " × " +
          cash(ld.rate) +
          " = " +
          cash(ld.amount) +
          " (" +
          t("cap") +
          " " +
          cash(ld.cap) +
          ")"
        : "—"}
    </>
  );
}
export function ScheduleSummary({ row }) {
  const t = usePlanText();
  const s = row.summary;
  const delta = (v) =>
    v == null
      ? ""
      : v === 0
        ? "On time"
        : Math.abs(v) + (v > 0 ? " days late" : " days early");
  return (
    <dl className="planFacts panel">
      {[
        ["Data date", day(row.dataDate)],
        ["Forecast finish", day(s.forecast)],
        ["Contract", day(s.contract), delta(s.contractDelta)],
        ["Baseline", day(s.baseline), delta(s.baselineDelta)],
        ["Critical path", s.criticalDays + " days"],
        ["Float to completion", s.float + " days"],
      ].map(([label, value, note]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>
            {t(value)}
            {note && <small>{t(note)}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Achieve({ g, m, actor, close, retry }) {
  const t = usePlanText();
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
    <Sheet
      label={t("Mark achieved") + " · " + m.code}
      close={close}
      busy={busy}
    >
      <p>{m.title}</p>
      {actor.permissions.includes("core.file.view") && (
        <RecordFiles
          actor={actor}
          projectId={g.project}
          entityType="proj_milestones"
          entityId={m.recordId}
          language={actor.language}
          kind="MILESTONE"
          addLabel={t("Photo")}
        />
      )}
      <form className="fields" onSubmit={save}>
        <label>
          {t("Achieved date")}
          <input type="date" name="actual" required />
        </label>
        {(message || error) && (
          <p role="status">{t(message || error.message)}</p>
        )}
        <button
          className="primary"
          disabled={busy || !record || message === "Waiting to send"}
        >
          {t("Mark achieved")}
        </button>
        <button type="button" onClick={close}>
          {t("Close")}
        </button>
      </form>
    </Sheet>
  );
}
export function Milestones({ g, actor, retry, t, run }) {
  const phone = usePhone();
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
        className={"milestoneRow" + (m.micro ? " subNode" : "")}
      >
        <b className="msTitle">
          {m.code} · {m.title}
        </b>
        <dl>
          {["Contract", "Baseline", "Forecast", "Achieved"].map((k) => (
            <div key={k}>
              <dt>{t(k)}</dt>
              <dd>{day(m[k.toLowerCase()])}</dd>
            </div>
          ))}
        </dl>
        <div className="msState">
          <strong
            className={m.delta > 0 && !m.achieved ? "latePlan" : "goodPlan"}
          >
            {t(m.status)}
          </strong>
          <small>
            {[
              m.contractual && t("Contractual"),
              m.paymentLinked && t("Payment-linked"),
              t(m.unlinked),
              m.paymentLinked &&
                t("Value") + " " + (m.value == null ? "—" : cash(m.value)),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        {m.payment != null && (
          <small className="msNote">
            {t("Payment of")} {cash(m.payment)} {t("moves from")}{" "}
            {day(m.contract).replace(/ \d{4}$/, "")} {t("to")} {day(m.forecast)}
          </small>
        )}
        {m.ld && (
          <small className="msNote">
            <LD ld={m.ld} />
          </small>
        )}
        {g.canAchieve && m.recordId && !m.achieved && !m.closed && (
          <button
            className={phone ? "iconButton" : undefined}
            aria-label={t("Mark achieved with photos")}
            title={t("Mark achieved with photos")}
            onClick={() => show(m)}
          >
            {phone ? (
              <Camera size={18} aria-hidden="true" />
            ) : (
              t("Mark achieved with photos")
            )}
          </button>
        )}
        {g.editable && g.state === "DRAFT" && g.canLink && m.activityId && (
          <label className="msNote">
            {t("Link project milestone")}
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
                {t("Choose milestone")}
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
      <DeskTabs>
        <button aria-pressed={contract} onClick={() => limit(!contract)}>
          {t("Contractual only")}
        </button>
        <button aria-pressed={late} onClick={() => filter(!late)}>
          {t("Late only")}
        </button>
        <span>
          {list.length} {t("milestones")}
        </span>
      </DeskTabs>
      <div className="panel planRecords">
        {list.filter((m) => !m.code.startsWith("S-")).map(card)}
      </div>
      {!!stages.length && (
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>
            {t("Billing stages ·")} {stages.length}
          </summary>
          {all && <div className="panel planRecords">{stages.map(card)}</div>}
        </details>
      )}
      {!list.length && <p>{t("No matching milestones")}</p>}
      {chosen && (
        <Achieve {...{ g, actor, retry }} m={chosen} close={() => show(null)} />
      )}
    </>
  );
}
