import { useEffect, useState } from "react";
import { api } from "../../platform/api/client";
import { saveDraft } from "./api";
const money = (n) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const hours = (n) => (n / 1000).toLocaleString("en-IN") + " h";
export function RentFacts({ q, t }) {
  const rule = (paid) => t(paid ? "Paid" : "Unpaid");
  return (
    <>
      <dl className="facts">
        {[
          ["Certified days", q.days],
          ["Working hours", hours(q.hoursMilli)],
          ["Idle hours", hours(q.idleMilli) + " · " + rule(q.paidIdle)],
          [
            "Breakdown hours",
            hours(q.breakdownMilli) + " · " + rule(q.paidBreakdown),
          ],
          ["Diesel", t(q.diesel)],
          ...(q.dieselPaise
            ? [["Diesel of our store taken back", money(q.dieselPaise)]]
            : []),
          [
            "Minimum guarantee",
            q.minimumMilli / 1000 +
              " " +
              t(q.basis === "HOUR" ? "Hours" : "Days"),
          ],
          ["Rent", money(q.rentPaise) + " · " + t(q.basis)],
          ["Mobilisation", money(q.mobilisationPaise)],
          ["Deductions", money(q.deductionsPaise)],
          ["GST", money(q.gstPaise) + " (" + q.gst + "%)"],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>
          {t("Certified shifts")} · {q.certified.length}
        </summary>
        {q.plannedDays && (
          <p>
            {t("Planned days")} · {q.plannedDays}
          </p>
        )}
        {q.certified.map((r) => (
          <p key={r.id}>
            {r.day} · {t(r.shift)} · {hours(r.working)} · {money(r.ratePaise)} ·{" "}
            {r.certifier}
            {r.wbs && " · " + r.wbs}
          </p>
        ))}
        {q.basis === "MONTH" && (
          <p>
            {t("Working days")} · {q.divisor}
          </p>
        )}
        {q.extraMilli > 0 && (
          <p>
            {t("Guarantee top-up")} · {q.extraMilli / 1000} ×{" "}
            {money(q.ratePaise)}
          </p>
        )}
      </details>
      {q.excluded.map((r) => (
        <p className="plantWarning" key={r.id}>
          {r.day} · {t(r.shift)} · {t("Not counted, not certified")}
        </p>
      ))}
      <small>{t("Confirm with tax adviser")}</small>
    </>
  );
}
const WorkChoice = ({ label, works, value, choose, busy, t }) => (
  <label className="rentWork">
    {t(label)}
    <select
      value={value}
      disabled={busy}
      onChange={(e) => choose(e.target.value)}
    >
      <option value="">{t("Choose")}</option>
      {(works ?? []).map((w) => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  </label>
);
/** A bill that was approved without its work waits outside the books. The maker of
 * hire bills names the work once; the amount stays. */
export function NameWork({ row, works, t, refresh }) {
  const [wbsCode, choose] = useState(""),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  async function save() {
    wait(true);
    try {
      await api("plant/hire-bills/" + row.id + "/work", {
        method: "POST",
        body: { version: row.version, wbsCode },
      });
      refresh();
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <p className="plantWarning">
        {t("The books need the work (WBS) of this bill")}
      </p>
      <WorkChoice
        label="Work (WBS)"
        value={wbsCode}
        {...{ works, choose, busy, t }}
      />
      {message && <p role="alert">{t(message)}</p>}
      <button
        type="button"
        className="primary"
        disabled={!wbsCode || busy}
        onClick={save}
      >
        {t("Save the work")}
      </button>
    </div>
  );
}
export default function RentDraft({
  choices,
  t,
  actor,
  open,
  refresh,
  edit = null,
}) {
  const [projectId, setProject] = useState(
    edit?.projectId ?? choices[0].projectId,
  );
  const current = choices.find((c) => c.projectId === projectId) ?? choices[0];
  const [month, setMonth] = useState((edit?.day ?? current.day).slice(0, 7));
  const [agreementId, select] = useState(edit?.fields?.agreementId ?? "all");
  const [works, name] = useState(
    edit?.fields?.wbsCode
      ? { [edit.fields.agreementId]: edit.fields.wbsCode }
      : {},
  );
  const [rows, set] = useState(null),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  const options = current.agreements.filter(
    (a) => a.from.slice(0, 7) <= month && a.to.slice(0, 7) >= month,
  );
  useEffect(() => {
    const controller = new AbortController();
    set(null);
    say("");
    if (month)
      api("plant/hire-bills/preview", {
        method: "POST",
        body: { projectId, month, agreementId },
        signal: controller.signal,
      })
        .then((d) => {
          if (!controller.signal.aborted) set(d.rows);
        })
        .catch((e) => {
          if (!controller.signal.aborted) say(e.message);
        });
    return () => controller.abort();
  }, [projectId, month, agreementId]);
  async function save(row) {
    wait(true);
    say("");
    try {
      const { queued, result } = await saveDraft(actor, "hire-bill", {
        projectId,
        agreementId: row.agreementId,
        month,
        wbsCode: works[row.agreementId] ?? "",
        ...(edit
          ? { id: edit.id, version: edit.version, note: edit.note }
          : {}),
      });
      if (queued) return say("Queued as draft");
      refresh();
      open(result.id, {});
    } catch (e) {
      if (e.status === 409 && e.fields?.existingId) {
        refresh();
        open(e.fields.existingId, {});
      } else say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="stack rentDraft">
      <div className="heading">
        <h2>1 · {t("Month and agreement")}</h2>
        {edit && (
          <button onClick={() => open(edit.id, {})}>{t("Cancel")}</button>
        )}
      </div>
      <div className="plantRateFilters">
        {choices.length > 1 && (
          <label>
            {t("Project")}
            <select
              disabled={!!edit || busy}
              value={projectId}
              onChange={(e) => {
                setProject(e.target.value);
                select("all");
              }}
            >
              {choices.map((p) => (
                <option key={p.projectId}>{p.projectId}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Month")}
          <input
            type="month"
            required
            disabled={!!edit || busy}
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              select("all");
            }}
          />
        </label>
        <label>
          {t("Hire agreement")}
          <select
            disabled={!!edit || busy}
            value={agreementId}
            onChange={(e) => select(e.target.value)}
          >
            <option value="all">{t("All hired machines")}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.tag} · {o.from}
              </option>
            ))}
          </select>
        </label>
      </div>
      {message && <p role="alert">{t(message)}</p>}
      {rows && <h2>2 · {t("Check certified attendance")}</h2>}
      {rows?.length === 0 && <p>{t("No matching records")}</p>}
      <div className="rentCards">
        {rows?.map((q) => (
          <article className="panel padBox detail stack" key={q.agreementId}>
            <div className="heading">
              <h3>
                {q.tag} · {q.machine}
              </h3>
              <strong>{money(q.totalPaise)}</strong>
            </div>
            <small>
              {q.supplier} · {q.day} – {q.through}
            </small>
            <RentFacts q={q} t={t} />
            {q.unplaced && q.totalPaise > 0 && (!q.existingId || edit) && (
              <WorkChoice
                label="Work (WBS) of the shifts that name none"
                works={current.works}
                value={works[q.agreementId] ?? ""}
                choose={(v) => name({ ...works, [q.agreementId]: v })}
                {...{ t, busy }}
              />
            )}
            {q.existingId && !edit ? (
              <button
                className="primary"
                onClick={() => open(q.existingId, {})}
              >
                {t("Open draft")} · {t(q.state)}
              </button>
            ) : (
              <button
                className="primary"
                disabled={!q.totalPaise || busy}
                onClick={() => save(q)}
              >
                {t(edit ? "Refresh draft" : "Save draft")}
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
