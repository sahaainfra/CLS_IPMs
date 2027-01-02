// The norm of each work, and the works that the machines stood on.
import { useEffect, useState } from "react";
import { Plus, Ruler, Save, Trash2, Truck } from "lucide-react";
import { gapWords, normSources } from "../../../shared/siteProductivity";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { useSend } from "../proc/parts";
import { ItemWait } from "./DeskItem";
import { amount } from "./deskParts";
import { Period } from "./productivityParts";
const size = (micro) => amount(Math.round(micro / 1000));
// "Carpenter 0.500, Helper 0.500"
const lines = (list) => list.map((l) => l.label + " " + size(l.micro)).join(" · ");
export function Norms({ t, project }) {
  const [version, bump] = useState(0),
    { data, error } = useServerData(
      true,
      "site/productivity/norms",
      "",
      { projectId: project },
      String(version),
      true,
    );
  if (!data) return <ItemWait error={error} t={t} />;
  return (
    <section className="siteCard" data-norms>
      <DeskSection title={t("Norms")} icon={Ruler} count={data.rows.length}>
        <p className="siteNote">
          {t("A norm is the labour and the machine time of a released rate analysis. A work without one is not compared.")}
        </p>
        {data.rows.length ? (
          <ul className="siteChanges outputNorms">
            {data.rows.map((r) => (
              <NormRow
                key={r.id + (r.chosen?.version ?? 0)}
                {...{ r, t }}
                several={data.projects.length > 1}
                canChoose={data.canChoose.includes(r.projectId)}
                done={() => bump((n) => n + 1)}
              />
            ))}
          </ul>
        ) : (
          <p className="siteNote" role="status">
            {t("Nothing is measured yet")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
function NormRow({ r, t, several, canChoose, done }) {
  const [code, pick] = useState(r.chosen?.code ?? ""),
    { busy, send, error } = useSend("site/productivity/", t),
    n = r.norm;
  return (
    <li data-norm={r.wbsCode + " " + r.unit}>
      <span>
        <b>
          {r.name ?? r.wbsCode} · {r.unit}
        </b>
        <small>{[several && r.projectId, r.wbsCode].filter(Boolean).join(" · ")}</small>
        {n ? (
          <>
            <small>
              {n.code} · {n.title} · {t(normSources[r.source])}
            </small>
            {n.labour.length > 0 && (
              <small>
                {t("Labour days")} / {amount(n.basisMilli)} {n.unit}: {lines(n.labour)}
              </small>
            )}
            {n.machines.length > 0 && (
              <small>
                {t("Machine hours")} / {amount(n.basisMilli)} {n.unit}: {lines(n.machines)}
              </small>
            )}
            {n.others.length > 0 && (
              <small>
                {t("Not compared, in another unit")}: {n.others.join(", ")}
              </small>
            )}
          </>
        ) : (
          <small className="outputGap">{t(gapWords[r.word])}</small>
        )}
      </span>
      {canChoose && (r.choices.length > 0 || r.chosen) ? (
        <span className="outputChoose siteForm">
          <label>
            {t("Rate analysis")}
            <select value={code} onChange={(e) => pick(e.target.value)}>
              <option value="">{t("As the estimate says")}</option>
              {r.choices.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          </label>
          {code !== (r.chosen?.code ?? "") && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() =>
                send(
                  "norms",
                  "PUT",
                  {
                    projectId: r.projectId,
                    wbsCode: r.wbsCode,
                    unit: r.unit,
                    code: code || null,
                    version: r.chosen?.version ?? 0,
                  },
                  done,
                )
              }
            >
              <Save size={15} aria-hidden="true" />
              {t("Save")}
            </button>
          )}
          {error}
        </span>
      ) : (
        canChoose &&
        !n && <small className="outputGap">{t("No released rate analysis in this unit")}</small>
      )}
    </li>
  );
}
export function MachineHours({ t, project, tell }) {
  const [period, span] = useState({ kind: "week", from: "", to: "" }),
    [version, bump] = useState(0),
    asked = {
      ...(period.from && { from: period.from }),
      ...(period.to && { to: period.to }),
    },
    { data, error } = useServerData(
      true,
      "site/productivity/machines",
      "",
      { projectId: project, ...asked },
      String(version),
      true,
    ),
    [today, keep] = useState("");
  // The first answer ends today; the choices of a period count back from it.
  useEffect(() => {
    if (data && !today) keep(data.to);
  }, [data, today]);
  return (
    <>
      <Period
        {...{ t, period, data, today }}
        choose={(next) => {
          span(next);
          tell({ from: next.from, to: next.to });
        }}
      />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <section className="siteCard" data-machines>
          <DeskSection title={t("Machine hours")} icon={Truck} count={data.rows.length}>
            <p className="siteNote">
              {t("Put the hours of each approved log on the works of its day.")}
            </p>
            {data.rows.length ? (
              <ul className="siteChanges outputNorms">
                {data.rows.map((r) => (
                  <LogRow
                    key={r.id + r.parts.map((p) => p.id + p.version).join()}
                    {...{ r, t }}
                    canWrite={data.canWrite.includes(r.projectId)}
                    several={data.projects.length > 1}
                    done={() => bump((n) => n + 1)}
                  />
                ))}
              </ul>
            ) : (
              <p className="siteNote" role="status">
                {t("No approved machine log in this time")}
              </p>
            )}
          </DeskSection>
        </section>
      )}
    </>
  );
}
function LogRow({ r, t, canWrite, several, done }) {
  const first = r.parts.map((p) => ({ activityId: p.activityId, hours: String(p.hoursMilli / 1000) })),
    [parts, set] = useState(first),
    { busy, send, error } = useSend("site/productivity/machines/", t),
    writes = canWrite && r.workingMilli > 0 && r.works.length > 0,
    milli = (p) => Math.round(Number(p.hours) * 1000),
    given = parts.reduce((n, p) => n + (milli(p) || 0), 0),
    change = (i, next) => set(parts.map((p, n) => (n === i ? { ...p, ...next } : p))),
    free = r.works.filter((w) => !parts.some((p) => p.activityId === w.id)),
    changed = JSON.stringify(parts) !== JSON.stringify(first);
  return (
    <li data-log={r.number}>
      <span>
        <b>
          {r.machine} · {r.machineCode}
        </b>
        <small>
          {[several && r.projectId, fullDate(r.day), r.number, r.operator].filter(Boolean).join(" · ")}
        </small>
        <small>
          {t("Hours on works")} {amount(given)} / {amount(r.workingMilli)}
        </small>
        {!writes &&
          r.parts.map((p) => (
            <small key={p.id}>
              {p.activity} {amount(p.hoursMilli)}
            </small>
          ))}
        {canWrite && !r.works.length && (
          <small className="outputGap">{t("Nothing was measured on this day")}</small>
        )}
      </span>
      {writes && (
        <span className="outputChoose siteForm">
          {parts.map((p, i) => (
            <span key={i} className="outputPart">
              <select
                aria-label={t("Work")}
                value={p.activityId}
                onChange={(e) => change(i, { activityId: e.target.value })}
              >
                {r.works
                  .filter((w) => w.id === p.activityId || free.includes(w))
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
              </select>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.001"
                aria-label={t("Hours")}
                value={p.hours}
                onChange={(e) => change(i, { hours: e.target.value })}
              />
              <button
                type="button"
                aria-label={t("Remove")}
                onClick={() => set(parts.filter((_, n) => n !== i))}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </span>
          ))}
          <span className="siteActs">
            {free.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  set([
                    ...parts,
                    { activityId: free[0].id, hours: String(Math.max(0, r.workingMilli - given) / 1000) },
                  ])
                }
              >
                <Plus size={15} aria-hidden="true" />
                {t("Add work")}
              </button>
            )}
            {changed && (
              <button
                type="button"
                className="primary"
                disabled={busy || parts.some((p) => !(milli(p) > 0)) || given > r.workingMilli}
                onClick={() =>
                  send(
                    r.id,
                    "PUT",
                    {
                      known: r.parts.map((p) => p.id + ":" + p.version),
                      parts: parts.map((p) => ({ activityId: p.activityId, hoursMilli: milli(p) })),
                    },
                    done,
                  )
                }
              >
                <Save size={15} aria-hidden="true" />
                {t("Save")}
              </button>
            )}
          </span>
          {given > r.workingMilli && (
            <p role="alert">{t("More hours than the machine worked")}</p>
          )}
          {error}
        </span>
      )}
    </li>
  );
}
