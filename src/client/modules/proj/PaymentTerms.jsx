import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Pending, fmtDate } from "../est/common";
import { cash, Input, Terms } from "./Inputs";
import { absent, toClauses, termMap } from "./contractTerms";
const groups = [
  [
    "Guarantees and deposits",
    "Performance guarantee",
    "Security deposit",
    "Retention",
  ],
  ["Advances", "Mobilisation advance", "Secured advance"],
  [
    "Bills and deductions",
    "Billing and payment",
    "Minimum interim bill",
    "Deductions from bills",
    "GST on the sale value",
  ],
  [
    "Changes and prices",
    "Price escalation",
    "Deviation limit",
    "Quantity variation",
    "Item variation rates",
  ],
  ["Payment stages", "Payment stages", "By contract type"],
  ["Defect liability", "Defect liability"],
  ["LD", "Milestone terms", "Micro milestones"],
  ["Points to raise", "Points to raise"],
];
const points = "Points to raise";
function ClauseEditor({ p, data, title, draft, t, close, done }) {
  const [form, set] = useState({ ...p, terms: draft }),
    [reason, explain] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const signed = data.pack.state === "APPROVED" || p.approval === "APPROVED";
  async function save() {
    wait(true);
    try {
      const clauses = toClauses(form.terms).filter((r) => r.title === title);
      const response = await api(
        "proj/baseline-packs/" + data.pack.id + (signed ? "/amend" : ""),
        {
          method: signed ? "POST" : "PATCH",
          body: { version: data.version, clauses, reason },
        },
      );
      done(response);
    } catch (e) {
      fail(e.message);
      wait(false);
    }
  }
  return (
    <Sheet label={t("Edit terms")} close={close} busy={busy}>
      <div className="stack">
        <Terms
          p={form}
          clauseOnly
          o={{}}
          title={title}
          change={(patch) => set({ ...form, ...patch })}
        />
        {signed && (
          <Input label="Amendment reason" value={reason} set={explain} />
        )}
        {error && <p role="alert">{t(error)}</p>}
        <div className="chips">
          <button disabled={busy} onClick={close}>
            {t("Cancel")}
          </button>
          <button
            className="primary"
            disabled={busy || (signed && reason.trim().length < 5)}
            onClick={save}
          >
            {t(signed ? "Send amendment" : "Save draft")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
function Fields({ value, t }) {
  if (typeof value === "string")
    return (
      <p
        className={
          value === absent ? "muted" : value === "Not set" ? "projWarn" : ""
        }
      >
        {t(value)}
      </p>
    );
  const rows = Array.isArray(value) ? value : [value];
  return rows.map((r, i) => (
    <div className="commercialBlock" key={i}>
      {r.item && <strong>{r.item}</strong>}
      {Object.entries(r)
        .filter(
          ([k, v]) =>
            !["item", "Amount", "amountPaise", "endsOn"].includes(k) &&
            v != null &&
            v !== "",
        )
        .map(([k, v]) => (
          <div className="commercialLine" key={k}>
            <span>{t(k)}</span>
            <b>
              {/^\d{4}-\d\d-\d\d$/.test(String(v))
                ? fmtDate(v)
                : k === "Rate"
                  ? cash(Math.round(Number(v) * 100))
                  : t(String(v))}
              {["Percent", "Plus", "Minus", "Limit"].includes(k) ? " %" : ""}
            </b>
          </div>
        ))}
      {r.amountPaise != null && <strong>{cash(r.amountPaise)}</strong>}
      {r.From && (
        <p>
          {r.endsOn
            ? t("Ends") + " " + fmtDate(r.endsOn)
            : t("Ends") + " " + r.Months + " " + t("months after handover")}
        </p>
      )}
    </div>
  ));
}
export default function PaymentTerms({ p, t, actor, select, change }) {
  const [rev, reload] = useState(0),
    [editor, edit] = useState(null),
    [photo, open] = useState("");
  const [picking, pick] = useState(false);
  const scope = p.basics.code;
  const { data, error } = useServerData(
    true,
    "proj/projects/" + scope + "/terms",
    "",
    undefined,
    String(rev),
  );
  if (!data)
    return <Pending {...{ t, error }} reload={() => reload(rev + 1)} />;
  const editable =
    data.pack &&
    data.canEdit &&
    !data.pending &&
    (data.pack.state === "APPROVED" || p.approval === "DRAFT");
  const start = (title, mutate = null) => {
    const draft = structuredClone(data.terms);
    if (mutate) mutate((draft[points] ??= []));
    edit({ draft, title });
  };
  const stages = data.items.find((i) => i.title === "Payment stages")?.value;
  const roots = Array.isArray(stages) ? stages.filter((r) => !r.Parent) : [];
  const show = (item) => {
    if (!item) return null;
    const { title, value, source, ref, amountPaise } = item;
    const field = termMap[title] && value !== absent;
    return (
      <section
        key={title}
        className="compareLine stack"
        id={"term-" + title}
        tabIndex={-1}
      >
        <b>{t(title)}</b>
        <small>
          {t(source)} {ref && " · " + ref}
        </small>
        {title === "Payment stages" ? (
          <>
            {data.contractType === "ITEM_RATE" && (
              <p>{t("Paid on measured quantities at BOQ rates")}</p>
            )}
            {[...new Set(roots.map((r) => r.Part))].map((part) => {
              const rows = roots.filter((r) => r.Part === part),
                sum =
                  rows.reduce((n, r) => n + Math.round(r.Weight * 100), 0) /
                  100;
              return (
                <div key={part}>
                  <b>{part}</b>
                  {rows.map((r) => (
                    <div className="commercialLine" key={r.item}>
                      <span>
                        {r.item} · {r.Name}
                      </span>
                      <b>{r.Weight} %</b>
                    </div>
                  ))}
                  <strong className={sum === 100 ? "" : "projWarn"}>
                    {t("Total")} · {sum} %
                  </strong>
                </div>
              );
            })}
            <button onClick={() => select(7)}>{t("Billing basis")}</button>
          </>
        ) : title === points && Array.isArray(value) ? (
          <>
            {value.map((r, i) => (
              <div key={i} className="stack">
                <Fields value={r} t={t} />
                {editable && r.Status !== "Answered" && (
                  <button
                    onClick={() =>
                      start(title, (rows) =>
                        Object.assign(rows[i], {
                          Status: r.Status === "Raised" ? "Answered" : "Raised",
                          Date: p.today,
                        }),
                      )
                    }
                  >
                    {t(r.Status === "Raised" ? "Mark answered" : "Mark raised")}
                  </button>
                )}
              </div>
            ))}
            {editable && (
              <button
                onClick={() =>
                  start(title, (rows) =>
                    rows.push({ item: "", Status: "Open" }),
                  )
                }
              >
                {t("Add a point")}
              </button>
            )}
          </>
        ) : (
          <Fields value={value} t={t} />
        )}
        {amountPaise != null && title !== "GST on the sale value" && (
          <strong className="commercialAmount">{cash(amountPaise)}</strong>
        )}
        {title === "Deductions from bills" && (
          <small>{t("Confirm with tax adviser")}</small>
        )}
        {title === "GST on the sale value" && (
          <b>
            {cash(data.gstPaise)} · {t("Confirm with tax adviser")}
          </b>
        )}
        {title === "Performance guarantee" &&
          data.warnings.map((w) => (
            <p className="projWarn" key={w}>
              {t(w)}
            </p>
          ))}
        {editable &&
          ![
            "Payment stages",
            "Milestone terms",
            "GST on the sale value",
            "Micro milestones",
          ].includes(title) && (
            <div className="chips">
              <button onClick={() => start(title)}>{t("Edit terms")}</button>
              {field && data.canAmend && (
                <button onClick={change}>{t("Change contract")}</button>
              )}
            </div>
          )}
      </section>
    );
  };
  return (
    <section className="stack commercial termsBoard">
      <article className="panel padBox stack">
        <div className="heading">
          <h2>
            {t("To check")} · {data.checks.length}
          </h2>
          <small>
            {data.pack?.reference} · {t(data.pack?.state)}
          </small>
        </div>
        {data.checks.map((r, i) => (
          <button
            className="projWarn"
            key={i}
            onClick={() => document.getElementById("term-" + r.title)?.focus()}
          >
            {t(r.message)} ↓
          </button>
        ))}
        {data.pending && <p role="status">{t("Waiting for approval")}</p>}
      </article>
      <div className="commercialGrid">
        {groups.map(([group, ...titles]) => (
          <article className="panel padBox stack" key={group}>
            <h2>{t(group)}</h2>
            {group === "LD" && (
              <>
                <p>{data.ldSummary}</p>
                {data.ld && (
                  <>
                    <small>{t("Estimate from the contract text")}</small>
                    <b>
                      {cash(data.ld.ratePaise)} ·{" "}
                      {t(data.ld.unit === "week" ? "a week" : "a day")} ·{" "}
                      {t("Cap")} {cash(data.ld.capPaise)}
                    </b>
                  </>
                )}
                <button onClick={() => select(2)}>{t("Milestones")}</button>
              </>
            )}
            {titles.map((title) =>
              show(data.items.find((i) => i.title === title)),
            )}
            {data.canAttach && (
              <button onClick={() => open(group)}>
                {t("Add a photo of this clause")}
              </button>
            )}
          </article>
        ))}
      </div>
      {editable && (
        <PhoneActionBar>
          <button className="primary" onClick={() => pick(true)}>
            {t("Edit terms")}
          </button>
        </PhoneActionBar>
      )}
      {picking && (
        <Sheet label={t("Edit terms")} close={() => pick(false)}>
          <div className="stack">
            {groups
              .flatMap(([, ...titles]) => titles)
              .filter(
                (title) =>
                  ![
                    "Payment stages",
                    "Milestone terms",
                    "Micro milestones",
                    "GST on the sale value",
                  ].includes(title),
              )
              .map((title) => (
                <button
                  key={title}
                  onClick={() => {
                    pick(false);
                    start(title);
                  }}
                >
                  {t(title)}
                </button>
              ))}
          </div>
        </Sheet>
      )}
      {editor && (
        <ClauseEditor
          {...{ ...editor, p, t, data }}
          close={() => edit(null)}
          done={() => {
            edit(null);
            reload(rev + 1);
          }}
        />
      )}
      {photo && (
        <Sheet label={t(photo)} close={() => open("")}>
          <RecordFiles
            actor={actor}
            language={actor.language}
            projectId={scope}
            entityType="proj_baseline_packs"
            entityId={data.pack.id}
            kind="CLAUSE_PHOTO"
            captionTitle={photo}
            startOpen
          />
          <button onClick={() => open("")}>{t("Close")}</button>
        </Sheet>
      )}
    </section>
  );
}
