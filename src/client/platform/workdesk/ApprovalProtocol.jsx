import { namedPaper } from "../../../shared/ownPapers.js";
import { PageHeader } from "./PageHeader";
import { say as word } from "../../../shared/words/say.js";
import { approvalText } from "../../../shared/i18n/locales/te/approvals.js";
import { fullDate } from "../../../shared/longDate";
import { signatureText } from "../../../shared/i18n/locales/te/signatures.js";
import { Review, Factor } from "../../modules/updates/Review";
import { setupText } from "../../modules/core/home/labels";
import { useState, useEffect, useRef } from "react";
import { Check, Clock3, CornerDownLeft, Minus, History } from "lucide-react";
import { workflowRequest, documentQuery } from "../../modules/workflow/api";
import { translate, displayTime } from "../../modules/workflow/labels";
import { planText } from "../../modules/plan/text";
import { StaffCard } from "../../modules/hr/StaffCard";
import { PhoneActionBar } from "./PhoneActionBar";
import "./approval.css";

const actions = {
  submit: "SUBMITTED",
  approve: "APPROVED",
  return: "RETURNED",
  resubmit: "RESUBMITTED",
  reject: "REJECTED",
  withdraw: "WITHDRAWN",
  acknowledge: "ACKNOWLEDGED",
};
// How long a step took: 2 d 3 h, 1 h 30 min.
export function took(ms, language = "en") {
  const minutes = Math.max(1, Math.round(ms / 60000));
  return [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
    .map((n, i) => n > 0 && n + " " + word(language,["d","h","min"][i]))
    .filter(Boolean)
    .slice(0, 2)
    .join(" ");
}
export function useWorkflow(path) {
  const [result, set] = useState(null);
  const [attempt, reload] = useState(0);
  useEffect(() => {
    let active = true;
    if (!path) return;
    workflowRequest(path)
      .then((data) => {
        if (active) set({ path, data });
      })
      .catch(() => {
        if (active) set({ path, error: true });
      });
    return () => {
      active = false;
    };
  }, [path, attempt]);
  return {
    data: result?.path === path ? result.data : null,
    error: result?.path === path && result.error,
    retry: () => {
      set(null);
      reload((n) => n + 1);
    },
    update: (data) => set({ data, path }),
  };
}
export function ApprovalProtocol({
  standalone = false,
  docType,
  docId,
  language = "en",
  onChange = undefined,
  approveLabel = undefined,
  returnLabel = undefined,
  returnEvidence = undefined,
  // What is decided, in one line above the buttons of a phone.
  summary = undefined,
  // What the module says of the document, for a page that shows only the approval.
  card = undefined,
  // A module that asks the maker for corrections or a reason opens its own form.
  maker: ownActions = undefined,
  // A page that decides with its own form shows the steps without the buttons.
  quiet = false,
}) {
  const signText = signatureText(language);
  const t = translate(language),
    said = planText(language),
    date = (at) => displayTime(at, language);
  const {
    data: p,
    error,
    retry,
    update,
  } = useWorkflow("protocol?" + documentQuery(docType, docId));
  const [busy, setBusy] = useState(false),
    [failed, fail] = useState(false),
    [comment, edit] = useState("");
  const [target, chooseTarget] = useState(0),
    [reject, rejecting] = useState(false);
  const budget = docType.startsWith("BUD_"),
    canReject = budget || docType === "PLANT_SERVICE_BILL" || ["CTR_WO","CTR_WO_RELEASE","CTR_DEBIT_NOTE"].includes(docType);
  const planning = docType.startsWith("PLAN_");
  // These pages name the people of every step and who is next.
  const named = planning || budget || namedPaper(docType);
  const dialog = useRef(null);
  const [extra, setExtra] = useState({ comment: "" }),
    [verify, show] = useState(false);
  if (error) return <button onClick={retry}>{t("retry")}</button>;
  if (!p)
    return (
      <div className="panel padBox" role="status">
        {t("loading")}
      </div>
    );
  const { generatedBy: maker, waitingWith: waiting } = p,
    // A module may ask for more words when a paper goes back.
    least = p.leastRemark ?? 5;
  const say = approvalText(language),
    kinds = { CHECK: "Check", APPROVE: "Approve", FINANCE: "Finance" };
  const label = (s) =>
    s.kind
      ? say(s.label)
      : language !== "en"
      ? [s.label, s.code].map(t).find((name, i) => name !== [s.label, s.code][i]) ||
        said(s.label)
      : s.label;
  async function act(action, verified = false) {
    if (action === "approve" && p.review?.stepUp && !verified) {
      show(true);
      return;
    }
    setBusy(true);
    fail(false);
    const path = ["withdraw", "resubmit"].includes(action)
      ? "instances/" + p.instanceId + "/" + action
      : "tasks/" + p.taskId + "/act";
    try {
      const next = await workflowRequest(path, {
        action,
        ...(action === "approve"
          ? extra
          : {
              comment: ["return", "reject"].includes(action)
                ? comment
                : extra.comment,
              ...(action === "return" && target ? { returnTo: target } : {}),
            }),
      });
      update(next);
      edit("");
      onChange?.(next);
    } catch (error) {
      fail(error.message);
    } finally {
      setBusy(false);
      dialog.current?.close();
    }
  }
  const buttons = !quiet && (
    <>
      {p.canAct.includes("return") && (
        <button
          disabled={busy}
          onClick={() => {
            rejecting(false);
            chooseTarget(0);
            dialog.current.showModal();
          }}
        >
          <CornerDownLeft size={16} />
          {returnLabel || t("return")}
        </button>
      )}
      {p.canAct.includes("approve") && (
        <button
          disabled={busy}
          className="primary"
          onClick={() => act("approve")}
        >
          <Check size={16} />
          {approveLabel || t("approve")}
        </button>
      )}
      {canReject && p.canAct.includes("reject") && (
        <button
          disabled={busy}
          onClick={() => {
            rejecting(true);
            dialog.current.showModal();
          }}
        >
          {said("Reject")}
        </button>
      )}
      {p.canResubmit && !budget && (
        <button
          disabled={busy}
          className="primary"
          onClick={() => ownActions ? ownActions.resubmit() : act("resubmit")}
        >
          {t(ownActions ? "correct" : "resubmit")}
        </button>
      )}
      {(p.canWithdraw || (ownActions && p.canResubmit)) && (
        <button disabled={busy} onClick={() => ownActions ? ownActions.withdraw() : act("withdraw")}>
          {t("withdraw")}
        </button>
      )}
    </>
  );
  const phoneCommands = !quiet && (
    <PhoneActionBar note={typeof summary === "function" ? p.card && summary(p.card) : summary}
      t={(key) => word(language, key)}>
      {buttons}
    </PhoneActionBar>
  );
  return (
    <section className="protocol" aria-busy={busy}>
      <div className="panel padBox">
        {standalone ? (
          <PageHeader
            title={p.docNo}
            t={(key) => word(language, key)}
            status={t(p.status) + (p.instanceId ? " · " + t("cycle") + " " + p.cycle : "")}
            detail={<div className="wfButtons">{buttons}</div>}
          />
        ) : (
          <header className="heading">
            <div>
              <small>
                {p.statusWord ? say(p.statusWord) : t(p.status)}
                {p.instanceId && " · " + t("cycle") + " " + p.cycle}
              </small>
              <h2>{p.docNo}</h2>
            </div>
            <div className="wfButtons">{buttons}</div>
          </header>
        )}
        {p.blocked && (
          <p className="wfBlocked" role="note">
            {say(p.blocked)}
          </p>
        )}
        {!standalone && phoneCommands}
        {p.review?.signature && (
          <p className="wfSignature">
            {p.review.signature.ready ? (
              signText("Your signature goes into the box") + " " + signText(p.review.signature.box)
            ) : (
              <>
                {signText("Only your name will print.")}{" "}
                <a href="#/me">{signText("Add your signature")}</a>
              </>
            )}
          </p>
        )}
        {p.card && card?.(p)}
        <div className="wfMaker">
          {t("generated")} <strong>{maker.name}</strong> · {say(said(maker.designation))}
          <br />
          {date(maker.at)}
        </div>
        {["HR_EXPENSE", "HR_EXIT"].includes(docType) && p.details && (
          <div className="panel padBox">
            <strong>{p.details.title}</strong>
            {p.details.details !== p.details.title && (
              <p>{p.details.details}</p>
            )}
            <p>
              {p.details.day}
              {p.details.until && " – " + p.details.until}
            </p>
            {p.details.amountPaise != null && (
              <strong>
                {(p.details.amountPaise / 100).toLocaleString("en-IN", {
                  style: "currency",
                  currency: "INR",
                })}
              </strong>
            )}
          </div>
        )}
        {p.details?.staff && (
          <StaffCard staff={p.details.staff} language={language} />
        )}
        {p.details?.plant && (
          <p className="panel padBox">{p.details.plant.join(" · ")}</p>
        )}
        {p.details?.boxes && (
          <div className="panel padBox">
            <strong>
              {p.details.reportKey} · {t("effective")} {p.details.effectiveFrom}
            </strong>
            <p>
              {t("limit")} ₹
              {(p.details.limitPaise / 100).toLocaleString("en-IN")}
            </p>
            <ol>
              {p.details.boxes.map((box, i) => (
                <li key={i}>
                  <strong>
                    {setupText(language)(
                      ["Generated by", "Approved by", "Authorised by"][i],
                    )}
                  </strong>{" "}
                  · {box.designation} · {box.person || "—"} · {t("deputy")}{" "}
                  {box.deputy || "—"}
                </li>
              ))}
            </ol>
          </div>
        )}
        <ol className="wfSteps">
          {[...(p.before ?? []), ...p.steps, ...(p.after ?? [])].map((s, i) => (
            <li key={s.seq ?? s.code} data-state={s.state}>
              <span>
                {["APPROVED", "ACKNOWLEDGED"].includes(s.state) ? (
                  <Check size={16} />
                ) : s.state === "SKIPPED" ? (
                  <Minus size={16} />
                ) : (
                  (p.before?.length ? i + 1 : (s.seq ?? i + 1))
                )}
              </span>
              <div>
                <strong>{label(s)}</strong>
                <div>
                  {kinds[s.kind] && say(kinds[s.kind]) !== label(s) && say(kinds[s.kind]) + " · "}
                  {planning && s.code==="FIN" && s.state==="SKIPPED" ? said("Skipped: no money involved") : s.word ? say(s.word) : t(s.state)}
                  {!(planning && s.code==="FIN") && s.reason && (s.state === "SKIPPED" ? ": " : " · ") + say(t(s.reason))}
                  {s.words && " · " + say(s.words)}
                </div>
                {named && s.names?.length > 0 && (
                  <small>{s.names.join(", ")}</small>
                )}
                {(s.by || s.at) && !(s.on && !s.at) && (
                  <small>
                    {[s.by, s.title, s.at && date(s.at), s.tookMs > 0 && say("Took") + " " + took(s.tookMs, language)].filter(Boolean).join(" · ")}
                  </small>
                )}
                {s.marks?.length > 0 && (
                  <small>{s.marks.map((m) => word(language, m.key, m.values)).join(" · ")}</small>
                )}
                {s.on && !s.at && <small>{[s.by, fullDate(s.on)].filter(Boolean).join(" · ")}</small>}
                {s.remark && <small>{s.remark}</small>}
                {s.dueOn && (
                  <small>
                    {say("Due back")} {fullDate(s.dueOn)}
                  </small>
                )}
              </div>
            </li>
          ))}
        </ol>
        {waiting && (
          <div className="wfWaiting">
            <Clock3 size={18} />
            <div>
              {t("with")}{" "}
              <strong>{waiting.names.join(", ") || t("unassigned")}</strong>{" "}
              {t("since")} {date(waiting.since)}
              {waiting.cover && <p>{say(waiting.cover.holder + " on leave: with " + waiting.cover.cover + " as cover")}</p>}
              {planning && waiting.dueBy && <span> · {said(waiting.step)} · {word(language,"SLA")} {Math.round((Date.parse(waiting.dueBy)-Date.parse(waiting.since))/3600000)} {word(language,"h")}</span>}
              {named && waiting.dueBy && <p>{said("Due")} {date(waiting.dueBy)}</p>}
              {named && p.steps.find((s) => s.state === "PENDING") && (
                <p>
                  {said("Next ·")}{" "}
                  {p.steps
                    .find((s) => s.state === "PENDING")
                    ?.names?.join(", ")}
                </p>
              )}
            </div>
          </div>
        )}
        {failed && (
          <div role="alert">
            {failed || t("error")}
            <button
              onClick={() => {
                fail(false);
                retry();
              }}
            >
              {t("retry")}
            </button>
          </div>
        )}
      </div>
      {p.review && (
        <Review
          key={p.instanceId + p.taskId}
          p={p}
          update={update}
          edit={setExtra}
          lang={language}
        />
      )}
      {verify && (
        <Factor
          task={p.taskId}
          lang={language}
          close={() => show(false)}
          approve={() => act("approve", true)}
        />
      )}
      {p.history.length > 0 && <div className="panel padBox wfLog">
        <h2>
          <History size={18} />
          {t("history")}
        </h2>
        {Array.from({ length: p.cycle }, (_, i) => p.cycle - i).map((c) => (
          <div key={c}>
            <h3>
              {t("cycle")} {c}
            </h3>
            {p.history
              .filter((h) => h.cycle === c)
              .map((h, i) => (
                <div key={i} className="wfEntry">
                  <div>
                    <strong>{h.by}</strong> · {h.designation ? say(h.designation) : said(h.role)} · {t(actions[h.action])}
                  </div>
                  <small>
                    {[
                      date(h.at),
                      h.channel && word(language, h.channel === "PHONE" ? "on the phone" : "on the web"),
                      h.offline && word(language, "Without signal"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {h.remark && <blockquote>{h.remark}</blockquote>}
                </div>
              ))}
          </div>
        ))}
      </div>}
      {standalone && phoneCommands}
      <dialog ref={dialog} aria-label={returnLabel || t("return")}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (comment.trim().length >= least) act(reject ? "reject" : "return");
          }}
        >
          {(planning || budget) && !reject && (
            <label>
              {said("Send back to")}
              <select
                value={target}
                onChange={(e) => chooseTarget(Number(e.target.value))}
              >
                <option value="0">{said("Generated by")} · {maker.name}</option>
                {p.steps
                  .filter((s) => s.state === "APPROVED")
                  .map((s) => (
                    <option key={s.seq} value={s.seq}>
                      {label(s)} · {s.by}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            {p.leastRemark ? word(language, "Reason for sending back") : t("remark")}
            <textarea
              autoFocus
              required
              maxLength={2000}
              value={comment}
              onChange={(e) => edit(e.target.value)}
            />
            {p.leastRemark && (
              <small>
                {word(language, "At least {count} characters", { count: least })}
              </small>
            )}
          </label>
          <div className="heading">
            <button type="button" onClick={() => dialog.current.close()}>
              {t("cancel")}
            </button>
            <button
              disabled={busy || comment.trim().length < least}
              className="primary"
            >
              {reject ? said("Reject") : returnLabel || t("return")}
            </button>
          </div>
        </form>
        {(budget || (planning && p.canAct.includes("return"))) && !reject && returnEvidence}
      </dialog>
    </section>
  );
}
