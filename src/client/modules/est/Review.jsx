import { useEffect, useState } from "react";
import { api } from "../../platform/api/client";
import { inWords } from "../../../shared/rupees";
import { StepBar } from "../../platform/workdesk/StepBar";
import { rupees, useWrite, Actions } from "./common";
export function Review({ data: d, t, go, bid, reload }) {
  const r = d.selected;
  const { busy, save, error } = useWrite(t);
  const [checks, tick] = useState(d.checks),
    [sensitivity, change] = useState(String(d.sensitivity / 1000)),
    [discount, set] = useState(String((d.discount || 0) / 1000));
  const [preview, show] = useState(null),
    [failure, fail] = useState("");
  useEffect(() => {
    if (!bid || !d.figures) return;
    const ac = new AbortController();
    const timer = setTimeout(
      () =>
        api("est/estimates/" + r.id + "/bid-preview", {
          method: "POST",
          signal: ac.signal,
          body: {
            projectId: r.project,
            discount: Math.round(Number(discount) * 1000),
          },
        })
          .then((x) => {
            if (!ac.signal.aborted) {
              show(x);
              fail("");
            }
          })
          .catch((e) => {
            if (!ac.signal.aborted) fail(e.message);
          }),
      250,
    );
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [bid, r.id, r.project, d.figures, discount]);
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
          comments: Object.fromEntries(
            d.items.map((k) => [k, form.get(k) || ""]),
          ),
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
  if (bid && !d.figures)
    return (
      <div className="priceNote">
        {t("Selling price")} · {rupees(d.publicBid.net)} · {t("Bid value")} ·{" "}
        {rupees(d.publicBid.bid)}
      </div>
    );
  const figures = preview || d.figures;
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
                disabled={!d.canPreview}
                value={discount}
                onChange={(e) => {
                  set(e.target.value);
                  show(null);
                }}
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
          {failure && <p role="alert">{failure}</p>}
          <b>{inWords(figures.bid)}</b>
          {preview && (
            <section className="panel padBox stack">
              <b>
                {t("Margin")} ·{" "}
                {preview.margin == null ? "—" : preview.margin / 1000 + "%"} ·{" "}
                {t(preview.comparison)}
              </b>
              <h2>{t("Sensitivity")}</h2>
              {preview.sensitivity.map((x) => (
                <div className="estLine" key={x.material + x.change}>
                  <span>
                    {t(x.material)} {x.change}%
                  </span>
                  <b>{rupees(x.cost)}</b>
                </div>
              ))}
              <h2>{t("Assumptions register")}</h2>
              {d.assumptions.map((a, i) => (
                <p key={i}>{a}</p>
              ))}
            </section>
          )}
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
            <progress max={d.items.length} value={checks.length} />
            {d.items.map((k) => (
              <div className="reviewCheck" key={k}>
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
                  <span>{t(checks.includes(k) ? "Done" : "Needs work")}</span>
                </label>
                <input
                  aria-label={t("Comment") + " · " + t(k)}
                  name={k}
                  maxLength={500}
                  placeholder={t("Comment")}
                  readOnly={!d.canReview}
                  defaultValue={d.evidence[k]?.comment || ""}
                />
                {d.evidence[k] && (
                  <small>
                    {d.evidence[k].by} ·{" "}
                    {new Date(d.evidence[k].at).toLocaleString("en-IN")}
                  </small>
                )}
              </div>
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
        <button
          type="button"
          onClick={() =>
            go("/est/estimate", "All", r.id, r.project, { tab: "approvals" })
          }
        >
          {t("Approvals")}
        </button>
        {bid && d.canWithdraw && (
          <button
            type="button"
            onClick={() =>
              save(
                "/workflow/instances/" + d.instanceId + "/withdraw",
                {},
                () => reload(),
              )
            }
          >
            {t("Withdraw discount")}
          </button>
        )}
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
