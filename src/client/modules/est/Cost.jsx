import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Sheet } from "../../platform/workdesk/RecordFiles";
import { Actions, Pending, rupees, useWrite } from "./common";
import { Field } from "./Builder";
import { StepBar } from "../../platform/workdesk/StepBar";
export function Cost({ tab, row, r, t, reload, go }) {
  const base = "estimates/" + row.id + "/",
    p = row.project;
  const { data: d, error } = useServerData(
    row.id,
    "est/" + base + "summary",
    p,
  );
  const history = useServerData(
    row.approval && tab === "Approvals",
    "est/" + base + "history",
    p,
  );
  const [items, set] = useState(null),
    [note, write] = useState(""),
    [sheet, show] = useState(false);
  const { save, busy, error: problem } = useWrite(t);
  if (error || !d) return <Pending {...{ t, error, reload }} />;
  const key = tab.toLowerCase(),
    body = { projectId: p, version: row.version };
  const risk = key === "risks",
    list = items || d[key] || [],
    h = history.data;
  const editable = row.canEdit;
  /** @type {Array<[string,string,number?]>} */
  const fields = risk
    ? [
        ["title", "Risk"],
        ["probability", "Probability %", 1000],
        ["impact", "Impact", 100],
        ["owner", "Owner"],
      ]
    : [
        ["title", "Indirect head"],
        ["months", "Months", 1],
        ["monthly", "Monthly cost", 100],
      ];
  const act = (action) =>
    save(
      "/workflow/tasks/" + h.taskId + "/act",
      { action, comment: note },
      reload,
    );
  return (
    <div className="stack">
      {problem}
      {tab === "Summary" ? (
        <>
          <h2>{t("How the price is made")}</h2>
          {d.waterfall ? (
            <>
              {d.waterfall.map((l) => (
                <div
                  key={l.label}
                  className={
                    "estLine " +
                    (["Total cost", "Selling price", "Bid value"].includes(
                      l.label,
                    )
                      ? "priceNote"
                      : "priceLine")
                  }
                >
                  <span>
                    {t(l.label)} <small>{l.percent}%</small>
                    <br />
                    <progress max={100} value={Math.abs(l.percent)} />
                  </span>
                  <b>{rupees(l.amount)}</b>
                </div>
              ))}
              <b>
                {t("Margin")} · {d.margin == null ? "—" : d.margin / 1000 + "%"}{" "}
                · {t(d.comparison)} {d.target != null && d.target / 1000 + "%"}
              </b>
              <small>
                {d.profileCode ?? t("Profile")} {t("v")}{d.profileVersion || "—"} · {t(r.gst_treatment)} ·{" "}
                {d.reason}
              </small>
              {editable && (
                <details>
                  <summary>{t("Change terms")}</summary>
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = Object.fromEntries(
                        new FormData(e.currentTarget),
                      );
                      save(
                        base + "terms",
                        {
                          ...body,
                          ...v,
                          ...Object.fromEntries(
                            ["marginTarget", "overhead", "escalation"].map(
                              (k) => [k, Math.round(Number(v[k]) * 1000)],
                            ),
                          ),
                        },
                        reload,
                        "PUT",
                      );
                    }}
                  >
                    {["marginTarget", "overhead", "escalation"].map((k) => (
                      <label key={k}>
                        {t(k)} %
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max="100"
                          required
                          name={k}
                          defaultValue={
                            (k === "marginTarget"
                              ? d.target || 0
                              : r.settings[k] || 0) / 1000
                          }
                        />
                      </label>
                    ))}
                    <label>
                      {t("GST")}
                      <select
                        name="gstTreatment"
                        defaultValue={t(r.gst_treatment)}
                      >
                        <option value="CREDIT">{t("CREDIT")}</option>
                        <option value="LOAD">{t("LOAD")}</option>
                      </select>
                    </label>
                    <label>
                      {t("Reason")}
                      <input name="reason" required />
                    </label>
                    <button disabled={busy}>{t("Save")}</button>
                  </form>
                </details>
              )}
            </>
          ) : (
            <p>
              {t("Selling price")} {rupees(d.selling)} · {t("Bid value")}{" "}
              {rupees(d.bid)}
            </p>
          )}
        </>
      ) : tab === "Approvals" ? (
        <>
          <b>
            {row.code} {t("v")}{row.revision} · {p} · {t("Profile")} {t("v")}
            {d.profileVersion || "—"}
          </b>
          <div className="priceNote">
            {t("Selling price")} {rupees(d.selling)} · {t("Bid value")}{" "}
            {rupees(d.bid)}{" "}
            {d.margin != null && t("Margin") + " " + d.margin / 1000 + "%"}
          </div>
          <b>
            {t("Review")} · {d.reviewed}/5
          </b>
          {d.top.map((x) => (
            <div className="estLine" key={x.code}>
              <span>
                {x.code} · {x.title}
              </span>
              <b>{rupees(x.amount)}</b>
            </div>
          ))}
          {d.note && <p>{d.note}</p>}
          {h && (
            <>
              <b>
                {t("Cycle")} {h.cycle} · {h.waitingWith?.names.join(", ")}
              </b>
              <StepBar
                steps={h.steps.map((s) => s.label)}
                current={h.steps.filter((s) => s.state === "APPROVED").length}
              />
            </>
          )}
          <button onClick={() => go("/est/estimate", "All", row.id, p)}>
            {t("View full estimate")}
          </button>
          {editable && (
            <>
              {!d.canSubmit && <p>{t(d.reasonDisabled)}</p>}
              <button
                className="primary"
                disabled={!d.canSubmit}
                onClick={() => show(true)}
              >
                {t("Send for approval")}
              </button>
              {sheet && (
                <Sheet label={t("Send for approval")} close={() => show(false)}>
                  <div className="estPages stack">
                    <p>
                      {d.chain
                        .map((x) => [x.label, x.name].join(" · "))
                        .join(" → ")}
                    </p>
                    <Field label={t("Note")} value={note} onChange={write} />
                    {problem}
                    <button
                      disabled={busy}
                      onClick={() =>
                        save(base + "submit", { ...body, note }, reload)
                      }
                    >
                      {t("Submit")}
                    </button>
                    <button onClick={() => show(false)}>{t("Cancel")}</button>
                  </div>
                </Sheet>
              )}
            </>
          )}
          {h?.canAct.includes("approve") && (
            <>
              <Field label={t("Reason")} value={note} onChange={write} />
              <Actions>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => act("approve")}
                >
                  {t("Approve")}
                </button>
                <button
                  disabled={busy || note.trim().length < 5}
                  onClick={() => act("return")}
                >
                  {t("Send back")}
                </button>
              </Actions>
            </>
          )}
          {h?.canWithdraw && (
            <button onClick={() => save(base + "withdraw", body, reload)}>
              {t("Withdraw")}
            </button>
          )}
        </>
      ) : !d.waterfall ? (
        <p>{t("No permission")}</p>
      ) : (
        <>
          <b>
            {risk
              ? t("Contingency") + " · " + rupees(d.contingency)
              : t("Site overheads") +
                " · " +
                rupees(d.site) +
                " · " +
                (d.direct ? ((d.site / d.direct) * 100).toFixed(1) : 0) +
                "%"}
          </b>
          {risk && (
            <>
              <small>
                {t("Probability × impact")} · {t("Low to high")}
              </small>
              <div className="riskMatrix">
                {Array.from({ length: 9 }, (_, i) => (
                  <b className="priceNote" key={i}>
                    {
                      d.risks.filter(
                        (x) =>
                          Math.min(
                            2,
                            Math.floor((x.probability * 3) / 100000),
                          ) *
                            3 +
                            Math.min(
                              2,
                              Math.floor(
                                (x.impact * 3) /
                                  Math.max(...d.risks.map((r) => r.impact), 1),
                              ),
                            ) ===
                          i,
                      ).length
                    }
                  </b>
                ))}
              </div>
            </>
          )}
          {list.map((x, i) => (
            <section key={i} className="stack priceLine">
              <div className="priceFields">
                {fields.map(([k, label, factor]) =>
                  editable ? (
                    <Field
                      key={k}
                      label={t(label)}
                      value={x[k]}
                      factor={factor}
                      onChange={(v) =>
                        set(
                          list.map((y, j) => (i === j ? { ...y, [k]: v } : y)),
                        )
                      }
                    />
                  ) : (
                    <span key={k}>
                      {t(label)} ·{" "}
                      {factor === 100
                        ? rupees(x[k])
                        : factor
                          ? x[k] / factor
                          : x[k]}
                    </span>
                  ),
                )}
              </div>
              {!items && <b>{rupees(risk ? x.expected : x.amount)}</b>}
              {editable && (
                <button onClick={() => set(list.filter((_, j) => j !== i))}>
                  {t("Remove")}
                </button>
              )}
            </section>
          ))}
          {editable && (
            <Actions>
              <button
                onClick={() =>
                  set([
                    ...list,
                    risk
                      ? { title: "", probability: 0, impact: 0, owner: "" }
                      : { title: "", months: 1, monthly: 0 },
                  ])
                }
              >
                {t("Add")}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  save(base + key, { ...body, rows: list }, reload, "PUT")
                }
              >
                {t("Save")}
              </button>
            </Actions>
          )}
        </>
      )}
    </div>
  );
}
