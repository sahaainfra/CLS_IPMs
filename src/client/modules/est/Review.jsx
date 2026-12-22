import { useState } from "react";
import { bidPreview } from "../../../shared/estPages";
import { StepBar } from "../../platform/workdesk/StepBar";
import { rupees, useWrite, Actions } from "./common";
export function Review({ data: d, t, go, bid, reload }) {
  const r = d.selected;
  const { busy, save, error } = useWrite(t);
  const [checks, tick] = useState(d.checks),
    [sensitivity, change] = useState(String(d.sensitivity / 1000)),
    [discount, set] = useState(String((d.discount || 0) / 1000));
  const base = {
    id: r.id,
    projectId: r.project,
    version: r.version,
    reviewVersion: d.reviewVersion,
  };
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const fields = bid
      ? { discount: Math.round(Number(discount) * 1000) }
      : {
          checks,
          assumptions: String(form.get("notes"))
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          sensitivity: Math.round(Number(sensitivity) * 1000),
        };
    save(bid ? "bid-price" : "review", { ...base, ...fields }, () =>
      reload(
        t(
          !bid
            ? "Review saved"
            : d.state === "RETURNED"
              ? "Changes saved"
              : "Submitted",
        ),
      ),
    );
  }
  const other = (
    <button
      type="button"
      onClick={() =>
        go(bid ? "/est/review" : "/est/bid-price", "All", r.id, r.project)
      }
    >
      {t(bid ? "Estimate review" : "Bid price")}
    </button>
  );
  if (bid && !d.figures) return <p>{t("No permission")}</p>;
  const figures = bid
    ? bidPreview(
        d.figures.cost,
        d.figures.selling,
        Math.round(Number(discount) * 1000),
        d.gstMilli,
      )
    : null;
  const adjustable = d.canBid && d.ready;
  const amount = Math.round(
    ((d.figures?.cost || 0) * Number(sensitivity)) / 100,
  );
  return (
    <form className="stack" onSubmit={submit}>
      {bid ? (
        <>
          <div className="panel padBox stack estBid">
            <label>
              {t("Discount")} %
              <input
                type="number"
                required
                name="discount"
                min="0"
                step="0.001"
                max="99.999"
                disabled={!d.canBid}
                value={discount}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            {Object.entries({
              cost: "Cost",
              selling: "Selling value",
              discount: "Discount",
              net: "Net",
              gst: "GST",
              bid: "Bid value",
            }).map(([key, label]) => (
              <div
                className={"estLine " + (key === "bid" ? "estTotal" : "")}
                key={key}
              >
                <span>
                  {t(label)} {key === "gst" && " · " + d.gstMilli / 1000 + "%"}
                </span>
                <b>{rupees(figures[key])}</b>
              </div>
            ))}
            <small>{t("Confirm with tax adviser")}</small>
          </div>
          <section className="panel padBox stack">
            <h2>
              {t("Discount approval")} · {t(d.state)}
            </h2>
            <StepBar
              steps={[t("Draft"), ...d.steps.map(t), t("Approved")]}
              current={
                d.state === "APPROVED"
                  ? d.steps.length + 1
                  : d.state === "SUBMITTED"
                    ? d.at + 1
                    : 0
              }
            />
            {!d.ready && (
              <p>
                {t("Approve the estimate and complete all five checks first")}
              </p>
            )}
            {d.state !== "DRAFT" && (
              <button
                type="button"
                onClick={() =>
                  go("/work/approvals", "All", d.reviewId, r.project, {
                    q: "EST_BID",
                  })
                }
              >
                {t("Open approval")}
              </button>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="panel padBox stack">
            <h2>
              {t("Checklist")} · {checks.length}/{d.items.length}
            </h2>
            {d.items.map((k) => (
              <label className="estCheck" key={k}>
                <input
                  type="checkbox"
                  disabled={!d.canReview}
                  checked={checks.includes(k)}
                  onChange={(e) =>
                    tick(
                      e.target.checked
                        ? [...checks, k]
                        : checks.filter((item) => item !== k),
                    )
                  }
                />
                <b>{t(k)}</b>
                <span>{t(checks.includes(k) ? "Checked" : "Pending")}</span>
              </label>
            ))}
          </section>
          <section className="panel padBox stack">
            <label>
              {t("Assumptions register")}
              <textarea
                name="notes"
                rows={3}
                readOnly={!d.canReview}
                defaultValue={d.assumptions.join("\n")}
                placeholder={t("One assumption per line")}
              />
            </label>
            <label>
              {t("Sensitivity")} ± %
              <input
                required
                name="sensitivity"
                type="number"
                min="0"
                max="100"
                step="0.001"
                value={sensitivity}
                disabled={!d.canReview}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            {d.figures && (
              <>
                <p>
                  {t("Cost range")} · {rupees(d.figures.cost - amount)} –{" "}
                  {rupees(d.figures.cost + amount)}
                </p>
                <h2>{t("Unbalanced items")}</h2>
                {d.unbalanced.length ? (
                  d.unbalanced.map((i) => (
                    <p key={i.code}>
                      {i.code} · {i.title} · {rupees(i.difference)}
                    </p>
                  ))
                ) : (
                  <p>{t("No matching records")}</p>
                )}
              </>
            )}
          </section>
        </>
      )}
      {error}
      <Actions>
        {other}
        {(bid ? adjustable : d.canReview) && (
          <button className="primary" disabled={busy}>
            {t(
              !bid
                ? "Save review"
                : d.state === "RETURNED"
                  ? "Save changes"
                  : "Submit bid",
            )}
          </button>
        )}
      </Actions>
    </form>
  );
}
