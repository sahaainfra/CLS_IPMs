import { closurePath } from "../../../shared/closure";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {MaterialTab} from "./MaterialAccount";
import { RevisionList, CompareRevision, MeasurementCheck } from "./Revisions";
import { useState } from "react";
import { say } from "../../../shared/words/say";
import { orderPath, termLabels, termText } from "../../../shared/workOrders";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { sendFile } from "../../platform/files/upload";
import { ownerKey } from "../../platform/device/syncQueue";
import { Shell, useSend } from "../proc/parts";
import { fullDate } from "../fin/words";
import { quantity } from "../proc/words";
import { BudgetGate } from "../bud/gate/BudgetGate";
import { BudgetComparisonTable } from "./BudgetComparisonTable";
import { OrderList, money, pct, stateText } from "./OrderList";
import OrderEditor from "./OrderEditor";
import "./subcontracts.css";
const root = "ctr/work-orders";
export default function WorkOrders(ctx) {
  const { actor, scope, route, go, hasPath } = ctx,
    t = (k) => say(actor.language, k);
  const [rev, refresh] = useState(0),
    [editing, edit] = useState(""),
    [printing, print] = useState(false);
  const reload = () => refresh((n) => n + 1);
  const create = route.path === orderPath + "/new";
  const { data: d, error } = useServerData(
    !create,
    root + (route.id ? "/" + encodeURIComponent(route.id) : ""),
    "",
    route.id
      ? {}
      : {
          projectId: scope || "all",
          subcontractorId: route.listParams?.subcontractorId || "",
        },
    String(rev),
    true,
  );
  const back = () =>
    editing
      ? edit("")
      : route.id || create
        ? go(orderPath, "All", "", scope)
        : go("/ctr/sub");
  const phone = usePhone(),
    isEdit = editing && editing === d?.id;
  if (create || isEdit)
    return (
      <OrderEditor
        {...{
          ...ctx,
          t,
          back,
          order: isEdit ? d : null,
          done: (r) => {
            edit("");
            reload();
            go(orderPath, "All", r.id, r.projectId);
          },
        }}
      />
    );
  if (!d) return <Shell title={t("Work orders")} {...{ back, error, t }} />;
  if (route.revision != null && d.id)
    return (
      <CompareRevision
        key={d.id + route.revision}
        {...{ ...ctx, d, t, reload }}
      />
    );
  const start = d.canCreate && hasPath(orderPath + "/new") && !phone;
  const detail = !!route.id;
  return (
    <div className="woPage">
      <PageHeader
        title={
          detail
            ? phone
              ? d.reference
              : d.reference + " · " + d.subcontractor
            : t("Work orders")
        }
        status={
          detail
            ? t(d.state === "SUBMITTED" ? "Waiting" : stateText(d.state))
            : null
        }
        back={back}
        t={t}
        primary={
          start ? (
            <button
              className="primary"
              onClick={() =>
                go(
                  orderPath + "/new",
                  "All",
                  "",
                  scope === "all" ? d.projects[0].code : scope,
                )
              }
            >
              {t("New work order")}
            </button>
          ) : detail && d.money ? (
            <button onClick={() => print(true)}>{t("Print")}</button>
          ) : null
        }
      />
      {detail ? (
        <Order key={d.id} {...{ ...ctx, t, d, reload, edit }} />
      ) : (
        <OrderList {...{ data: d, t, go }} />
      )}
      {printing && detail && (
        <PrintSheet
          path={root + "/" + d.id + "/print"}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </div>
  );
}
const checks = {
  COMMGR: "Check rates, margin and changed terms",
  PROCMGR: "Check selection, class limit and current load",
  PM: "Check dates, readiness, materials and machines",
  ACCMGR: "Check tax, guarantee, recovery and payment terms",
  PD: "Check value, budget used and margin",
  DIR: "Check value, budget used and margin",
};
const stepNames = {
  COMMGR: "Checking",
  PROCMGR: "Procurement Manager",
  PM: "PM",
  FIN: "Finance",
  PD: "PD",
  DIR: "Director",
};
function Flow({ d, t }) {
  const steps =
    d.protocol?.steps.filter((x) => x.state !== "SKIPPED") ||
    (d.route === "CTR_WO_RELEASE"
      ? ["PROCMGR", "FIN"]
      : ["COMMGR", "PROCMGR", "PM", "FIN"]
    ).map((code) => ({ code, state: "PENDING" }));
  const selected = d.protocol?.waitingWith;
  return (
    <section className="panel padBox woStack">
      <div className="woFlow">
        {[
          ["Draft", d.state === "DRAFT" ? "WAITING" : "APPROVED"],
          ...steps.map((s) => [stepNames[s.code] || s.label, s.state]),
          [
            "Issued",
            d.issuedAt
              ? "APPROVED"
              : d.state === "APPROVED"
                ? "WAITING"
                : "PENDING",
          ],
          [
            "Accepted",
            d.acceptedAt
              ? "APPROVED"
              : d.state === "ISSUED"
                ? "WAITING"
                : "PENDING",
          ],
        ].map(([label, state], i) => (
          <span key={i} data-step={state}>
            {state === "APPROVED" ? "✓ " : ""}
            {t(label)}
          </span>
        ))}
      </div>
      <div>
        {selected && (
          <strong>
            {t("Waiting with")} {selected.names.join(", ")} ·{" "}
          </strong>
        )}
        {d.why}
      </div>
    </section>
  );
}
function Facts({ rows, t }) {
  return (
    <dl className="woFacts">
      {rows.filter(Boolean).map(([key, value]) => (
        <div key={key}>
          <dt>{t(key)}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Order(ctx) {
  const { d, t, actor, reload, go, edit } = ctx;
  const { busy, send, error } = useSend(root + "/" + d.id, t);
  const [tab, pick] = useState(
      ctx.route.tab==="material" && ctx.hasPath("/ctr/material-recons")?"Material":ctx.route.tab === "revisions" ? "Revisions" : "Items",
    ),
    [files, showFiles] = useState(false);
  const phone = usePhone();
  const tabs = [
    "Items",
    "Mapping",
    ...(d.money ? ["Terms", "Free issue"] : []),
    ...(ctx.hasPath("/ctr/material-recons")?["Material"]:[]),
    "Measurements",
    "Bills",
    "Revisions",
    ...(d.protocol ? ["Protocol"] : []),
    "History",
  ];
  const role = d.protocol?.waitingWith?.role;
  const gate = d.items.find((l) => l.gate.blocked);
  const margin = d.items.reduce((a, l) => a + (l.marginPaise || 0), 0);
  const negative = d.items.some((l) => l.negative);
  const left = (
    <>
      <DeskTabs className="woTabs" ref={(node) => {
        if (!node || tab !== "Material") return;
        const active = node.querySelector("[aria-pressed=true]");
        if (active instanceof HTMLElement)
          node.scrollLeft = Math.max(0, active.offsetLeft - node.offsetLeft - node.clientWidth / 3);
      }}>
        {tabs.map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => pick(k)}>
            {t(k)}
          </button>
        ))}
      </DeskTabs>
      {tab==="Material"&&<MaterialTab {...{d,t,actor,go}}/>}
      {["Items", "Mapping"].includes(tab) &&
        d.items.map((l, i) => (
          <article className="panel woStack padBox" key={l.id}>
            <div className="woLine">
              <h3>
                {i + 1}. {l.description}
              </h3>
              <b className={l.gate.blocked ? "woStop" : "woOK"}>
                {t(l.gate.result)}
              </b>
            </div>
            {tab === "Items" ? (
              <>
                <Facts
                  t={t}
                  rows={[
                    ["Quantity", quantity(l.quantityMilli, l.unit)],
                    d.money && ["Rate", money(l.ratePaise)],
                    d.money && ["Amount", money(l.amountPaise)],
                    d.money && ["Budget rate", money(l.budgetRatePaise)],
                    ["Measured", quantity(l.measuredMilli, l.unit)],
                    ["Billed", quantity(l.billedMilli, l.unit)],
                    [
                      "Balance",
                      quantity(l.quantityMilli - l.billedMilli, l.unit),
                    ],
                    [
                      "Certified",
                      pct(
                        Math.round(
                          (l.certifiedMilli * 10000) / l.quantityMilli,
                        ) / 100,
                      ),
                    ],
                    d.money && [
                      l.negative ? "Negative margin" : "Margin",
                      money(l.marginPaise),
                    ],
                  ]}
                />
                <button className="woLink" onClick={() => pick("Mapping")}>
                  {t("Mapping")} ·{" "}
                  {l.client?.itemCode ||
                    t(l.notInBoq ? "Not in client BOQ" : "BOQ")}{" "}
                  → {l.wbsCode} {l.costCode}
                </button>
                {l.milestones?.map((m) => (
                  <p key={m.dueOn}>
                    {fullDate(m.dueOn)} · {pct(m.shareBp / 100)}
                  </p>
                ))}
              </>
            ) : (
              <Mapping {...ctx} l={l} />
            )}
          </article>
        ))}
      {tab === "Terms" && (
        <section className="panel padBox woStack">
          <Facts
            t={t}
            rows={Object.entries(d.terms).map(([k, v]) => [
              termLabels[k],
              termText(k, v),
            ])}
          />
          <p>{d.termsReason}</p>
        </section>
      )}
      {tab === "Free issue" && (
        <section className="panel padBox woStack">
          {["freeIssue", "chargeable", "machines"].map((k, i) => (
            <div key={k}>
              <h3>
                {t(["Free issue", "Chargeable materials", "Our machines"][i])}
              </h3>
              {!d[k]?.length && "—"}
              {d[k]?.map((r, j) => (
                <p key={j}>
                  {r.name} ·{" "}
                  {i === 0
                    ? r.wbsCode +
                      " · " +
                      pct(r.allowanceBp / 100) +
                      " · " +
                      r.basis.replaceAll("_", " ")
                    : i === 1
                      ? t("Issue rate") + " + " + pct(r.handlingBp / 100)
                      : money(r.ratePaise) + " / " + r.unit}
                </p>
              ))}
            </div>
          ))}
        </section>
      )}
      {tab === "Revisions" && d.money && d.changesEnabled && (
        <RevisionList {...ctx} />
      )}
      {tab === "Measurements" && d.canCheckMeasurement && (
        <MeasurementCheck {...ctx} />
      )}
      {tab === "Bills" &&
        d.money &&
        d.items
          .filter((l) => l.approvedAfterWork)
          .map((l) => (
            <p className="panel padBox" key={l.id}>
              {l.description} · {t("Approved after the work")} · {l.lateReason}
            </p>
          ))}
      {(["Measurements", "Bills"].includes(tab) ||
        (tab === "Revisions" && (!d.money || !d.changesEnabled))) && (
        <section className="panel padBox">
          {d[tab.toLowerCase()].map((r) => (
            <p key={r.reference}>
              {r.reference} · {t(stateText(r.state))}{" "}
              {r.revision != null && "Rev " + r.revision}
            </p>
          ))}
          {!d[tab.toLowerCase()].length &&
            t(
              tab === "Measurements" && !d.canMeasure
                ? "Approve the work order before measurement"
                : tab === "Bills" && !d.canBill
                  ? "Accept the work order before billing"
                  : "No entries",
            )}
        </section>
      )}
      {tab === "History" && (
        <section className="panel padBox woStack">
          <p>
            {d.maker} · {fullDate(d.orderedOn)}
          </p>
          {[...(d.protocol?.history || []), ...(d.history || [])].map(
            (r, i) => (
              <p key={i}>
                {r.name || r.actorName || r.by} · {r.action} {r.remark}{" "}
                {r.method} {r.at && fullDate(r.at.slice(0, 10))}
              </p>
            ),
          )}
        </section>
      )}
      {d.money && tab === "Items" && (
        <section className="panel padBox woStack">
          <h3>{t("Terms that differ from standard")}</h3>
          <p>{d.differences?.join(" · ") || "—"}</p>
          <p>
            {t("Retention")} {pct(d.terms.retentionBp / 100)} ·{" "}
            {t("Payment days")} {d.terms.paymentDays} · {t("Recovery per bill")}{" "}
            {pct(d.terms.advanceRecoveryBp / 100)}
          </p>
          {d.gstSplit && (
            <p>
              {t("GST")} {pct(d.gstBp / 100)} · {d.gstSplit} · {t("TDS")}{" "}
              {d.tdsSection} {pct(d.tdsBp / 100)}
            </p>
          )}
          {!!d.terms.advanceBp && (
            <p>
              {t("Mobilisation advance")}{" "}
              {money(Math.round((d.terms.advanceBp * d.amountPaise) / 10000))} ·{" "}
              {d.terms.guarantee}
            </p>
          )}
          {d.machines?.map((m, i) => (
            <p key={i}>
              {m.name} · {money(m.ratePaise)} / {m.unit}
            </p>
          ))}
        </section>
      )}
      {d.money && tab === "Items" && (
        <details
          className="panel padBox"
          onToggle={(e) => showFiles(e.currentTarget.open)}
        >
          <summary>{t("Attachments")}</summary>
          {files && <Attachments {...ctx} />}
        </details>
      )}
    </>
  );
  const protocol = d.protocol && (
    <section
      className={
        "panel padBox woProtocol" +
        (d.protocol.canAct.length ? " woPending" : "")
      }
    >
      <ApprovalProtocol
        docType={d.docType}
        docId={d.id}
        language={actor.language}
        onChange={reload}
        summary={d.reference + " · " + money(d.amountPaise)}
      />
    </section>
  );
  return (
    <>
      <p>
        {phone && <strong>{d.subcontractor} · </strong>}
        {d.projectId} · {t(d.supply)} {d.comparison && " · " + d.comparison}{" "}
        {[d.startsOn, d.endsOn].filter(Boolean).map(fullDate).join(" – ")} ·{" "}
        {d.title}
      </p>
      {d.source !== "OPENING" && <Flow d={d} t={t} />}
      {d.money && tab!=="Material" && (
        <section className="panel padBox woStack">
          <Facts
            t={t}
            rows={[
              ["Value", money(d.amountPaise)],
              ["Open value", money(d.openPaise)],
              [
                negative ? "Negative margin" : "Margin",
                d.items.some((l) => l.marginPaise != null)
                  ? money(margin)
                  : "—",
              ],
              ["Budget used", pct(d.items[0]?.gate.usedPct)],
            ]}
          />
          {role && (
            <p>
              <strong>{t(checks[role] || "Approval protocol")}</strong> ·{" "}
              {d.firm.class} {money(d.firm.limit)} · {t("Current load")}{" "}
              {money(d.firm.loadPaise)}
            </p>
          )}
          {role === "PM" &&
            d.items.map(
              (l) =>
                l.activity && (
                  <p key={l.id}>
                    {l.activity.code} · {fullDate(l.activity.starts)} –{" "}
                    {fullDate(l.activity.finish)} · {t("Float")}{" "}
                    {l.activity.float} {t("days")}{" "}
                    {l.activity.critical && t("Critical")}
                  </p>
                ),
            )}
        </section>
      )}
      <div className="woActions">
        {d.canEdit && !phone && (
          <button onClick={() => edit(d.id)}>{t("Edit draft")}</button>
        )}
        {d.canEdit && !d.protocol && (
          <button
            className="primary"
            disabled={busy || !!gate}
            onClick={() => send("/submit", "POST", {}, reload)}
          >
            {t("Submit for approval")}
          </button>
        )}
        {d.canIssue && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => send("/issue", "POST", {}, reload)}
          >
            {t("Issue")}
          </button>
        )}
        {d.canCopy && (
          <button
            disabled={busy}
            onClick={() =>
              send("/copy", "POST", {}, (r) =>
                go(orderPath, "All", r.id, r.projectId),
              )
            }
          >
            {t("Copy to draft")}
          </button>
        )}
        {["APPROVED", "ISSUED", "CLOSED"].includes(d.state) &&
          ctx.hasPath(closurePath) && (
            <button
              onClick={() => go(closurePath, "All", d.id, d.projectId)}
            >
              {t("Close the work order")}
            </button>
          )}
        {error}
      </div>
      {d.canAccept && <Accept {...ctx} />}
      <div className={tab==="Material"?"woStack":"woLayout"}>
        <div className="woStack">
          {left}
          {tab === "Protocol" && protocol}
        </div>
        {tab!=="Material"&&<aside className="woStack">
          {d.money && <Budget {...ctx} />}
          {tab !== "Protocol" && protocol}
        </aside>}
      </div>
    </>
  );
}
function Mapping({ l, go, t, d }) {
  const link = (path, id, text) => (
    <button
      className="woLink"
      onClick={() => go(path, "All", id || "", d.projectId)}
    >
      {text}
    </button>
  );
  return (
    <div className="woStack">
      {l.client ? (
        link(
          "/proj/boq-mapping",
          l.client.id,
          l.client.itemCode +
            " · " +
            l.client.description +
            " · " +
            quantity(l.client.quantityMilli, l.client.unit) +
            " · " +
            money(l.client.ratePaise),
        )
      ) : (
        <p>
          {t(l.notInBoq ? "Not in client BOQ" : "BOQ")} ·{" "}
          {l.internalReason || "—"}
        </p>
      )}
      {link(
        "/proj/wbs",
        l.wbsId,
        l.wbsCode + " · " + (l.wbsName || l.description),
      )}
      {l.drawing && (
        <p>
          {t("Drawing")} · {l.drawing}
        </p>
      )}
      {l.budgetLineId &&
        link("/bud/budget", l.gate.budgetId, l.resource + " · " + l.costCode)}
      {l.activity &&
        link(
          "/plan/activities",
          l.activity.id,
          l.activity.code + " · " + l.activity.title,
        )}
    </div>
  );
}
function Budget(ctx) {
  const { d, go, t, hasPath } = ctx;
  const { send, busy, error } = useSend(root + "/" + d.id, t);
  const [show, set] = useState(false);
  const { data } = useServerData(show, "ctr/budget-comparison", "", {
    projectId: d.projectId,
    workOrderId: d.id,
  });
  return (
    <section className="panel padBox woStack">
      <h3>{t("Budget comparison")}</h3>
      {d.items.map((l) => {
        const g = l.gate;
        return (
          <div className="woStack" key={l.id}>
            <strong>
              {l.wbsCode} · {l.costCode}
            </strong>
            <dl className="woBudget">
              {[
                ["Budget", g.found ? money(g.budget) : "—"],
                [
                  "Other commitments",
                  money(
                    Math.max(
                      0,
                      g.used - (l.openPaise && d.canMeasure ? l.openPaise : 0),
                    ),
                  ),
                ],
                ["This work order", money(l.amountPaise)],
                ["Budget left", g.found ? money(g.leftAfter) : "—"],
                ["Used", pct(g.usedPct)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <strong className={g.blocked ? "woStop" : "woOK"}>
              {t(g.result)}
            </strong>
            {g.waiting && (
              <p>
                {g.waiting.reference} · {g.waiting.name}
              </p>
            )}
            {g.blocked && g.canAmend && !g.waiting && (
              <>
                <button
                  disabled={busy}
                  onClick={() =>
                    send("/revision", "POST", { itemId: l.id }, (r) =>
                      go("/bud/budget", "All", r.id, d.projectId),
                    )
                  }
                >
                  {t("Start a revision")}
                </button>
                {g.open && (
                  <button
                    className="woLink"
                    onClick={() =>
                      go("/bud/budget", "All", g.open.id, d.projectId)
                    }
                  >
                    {t("Open revision")} {g.open.revision} ·{" "}
                    {t(stateText(g.open.state))}
                  </button>
                )}
              </>
            )}
            {d.canEdit && d.canCheck && !g.blocked && (
              <BudgetGate
                ctx={ctx}
                input={{
                  ...g.query,
                  projectId: d.projectId,
                  amount: g.query.amountPaise / 100,
                  qty: g.query.quantityMilli / 1000,
                }}
              />
            )}
          </div>
        );
      })}
      {error}
      {hasPath("/ctr/sub/budget") && (
        <button className="woLink" onClick={() => set(!show)}>
          {t("Budget lines")}
        </button>
      )}
      {show && data && (
        <BudgetComparisonTable
          rows={data.rows}
          rights={data.rights}
          t={t}
          select={() => go("/ctr/sub/budget", "All", "", d.projectId)}
        />
      )}
    </section>
  );
}
function Attachments({ d, t, actor }) {
  const [kind, set] = useState("SCOPE");
  return (
    <>
      {d.canEdit && (
        <select
          value={kind}
          aria-label={t("Document type")}
          onChange={(e) => set(e.target.value)}
        >
          {["SCOPE", "DRAWING", "QUOTE"].map((k) => (
            <option key={k} value={k}>
              {t(stateText(k))}
            </option>
          ))}
        </select>
      )}
      <RecordFiles
        actor={actor}
        entityType="ctr_work_orders"
        entityId={d.id}
        projectId={d.projectId}
        kind={kind}
        canAttach={d.canEdit}
        language={actor.language}
      />
    </>
  );
}
function Accept({ d, actor, t, reload }) {
  const [code, set] = useState(""),
    [remark, change] = useState(""),
    [working, lock] = useState(false),
    [problem, fail] = useState("");
  const { send, busy, error } = useSend(root + "/" + d.id, t);
  async function upload(file) {
    if (!file) return;
    lock(true);
    fail("");
    try {
      const f = await sendFile({
        file,
        facts: { projectId: d.projectId },
        owner: ownerKey(actor),
        key: crypto.randomUUID(),
      });
      await send("/accept", "POST", { fileId: f.id }, reload);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel padBox woStack">
      <h3>{t("Record acceptance")}</h3>
      <div className="woActions">
        <label>
          {t("Signed copy photo")}
          <input
            type="file"
            accept="image/*"
            disabled={working || busy}
            onChange={(e) => upload(e.target.files[0])}
          />
        </label>
        <button
          disabled={busy}
          onClick={() => send("/code", "POST", {}, () => fail(t("Code sent")))}
        >
          {t("Send code")}
        </button>
        <label>
          {t("One-time code")}
          <input
            value={code}
            inputMode="numeric"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button
          disabled={busy || code.length !== 6}
          onClick={() => send("/accept", "POST", { code }, reload)}
        >
          {t("Accept")}
        </button>
        <label>
          {t("Remark")}
          <input value={remark} onChange={(e) => change(e.target.value)} />
        </label>
        <button
          disabled={busy || !remark.trim()}
          onClick={() =>
            send("/accept", "POST", { action: "change", remark }, reload)
          }
        >
          {t("Ask for a change")}
        </button>
      </div>
      {problem && <p role="status">{problem}</p>}
      {error}
    </section>
  );
}
