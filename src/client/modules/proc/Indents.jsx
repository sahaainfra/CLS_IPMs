import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useEffect, useState } from "react";
import {
  gateWords,
  indentStates,
  indentsPath,
  indentType,
  ordersPath,
  plansPath,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { milli, ReviseBudget, Shell, tones, useSend } from "./parts";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
const chips = [
  "DRAFT",
  "BLOCKED",
  "ITEM_CODE",
  "SUBMITTED",
  "RETURNED",
  "APPROVED",
  "ORDERED",
];
export default function Indents(props) {
  const { actor, route } = props,
    t = procText(actor.language);
  if (route.id) return <Indent key={route.id} {...props} t={t} />;
  if (route.q === "new") return <NewIndent {...props} t={t} />;
  return <List {...props} t={t} />;
}
function List({ route, go, scope, t }) {
  const phone = usePhone(),
    title = t("Indents"),
    state = chips.includes(route.q) ? route.q : "";
  const { data, error } = useServerData(
    true,
    "proc/indents",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    show = (q) => go(indentsPath, "All", "", scope, q ? { q } : {}),
    rows = data.rows.filter((r) => !state || r.state === state);
  const start = data.canCreate.length > 0 && (
    <button className="primary" onClick={() => show("new")}>
      {t("New indent")}
    </button>
  );
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Procurement")}
        back={() => go("/proc", "All", "", scope)}
        primary={start}
        phoneAction
      />
      <DeskTabs>
        {["", ...chips].map((key) => (
          <button
            key={key}
            aria-pressed={state === key}
            className={state === key ? "active" : ""}
            onClick={() => show(key)}
          >
            {t(key ? indentStates[key] : "All")}{" "}
            {key
              ? data.rows.filter((r) => r.state === key).length
              : data.rows.length}
          </button>
        ))}
      </DeskTabs>
      {rows.length ? (
        <TreeTable
          columns={[
            "Indent",
            "Project",
            "Raised by",
            "Need by",
            "Lines",
            "Amount at budget rate",
            "Budget check",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(indentsPath, "All", id, scope)}
          groups={[
            {
              id: "indents",
              label: "",
              flat: true,
              items: rows.map((r) => ({
                id: r.id,
                title: r.reference + " · " + r.item,
                detail: [name(r.project), fullDate(r.needBy), t(r.gateWords)]
                  .filter(Boolean)
                  .join(" · "),
                status: t(r.label),
                tone: tones[r.state],
                cells: [
                  name(r.project),
                  r.raisedBy,
                  fullDate(r.needBy),
                  r.lines,
                  <span key="amount" className="procDate">
                    {cash(r.amountPaise)}
                  </span>,
                  t(r.gateWords),
                  r.waitingWith.join(", ") || "—",
                  <span
                    key="status"
                    className={"status " + (tones[r.state] ?? "")}
                  >
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No indents here")}</p>
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
function NewIndent({ go, scope, actor, t }) {
  const { data, error } = useServerData(true, "proc/indents", "", {
    projectId: "all",
  });
  const back = () => go(indentsPath, "All", "", scope),
    title = t("New indent"),
    [chosen, choose] = useState(scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const projects = data.projects.filter((p) => data.canCreate.includes(p.code));
  if (!projects.length)
    return <Shell {...{ title, back, t }} error={{ status: 403 }} />;
  const project = projects.some((p) => p.code === chosen)
    ? chosen
    : projects[0].code;
  const open = (indent) => go(indentsPath, "All", indent.id, scope);
  return (
    <div className="finMaster procPage">
      <PageHeader t={t} title={title} parent={t("Indents")} back={back} />
      {projects.length > 1 && (
        <div className="panel padBox fields finForm">
          <label>
            {t("Project")}
            <select value={project} onChange={(e) => choose(e.target.value)}>
              {projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <FromPlan key={project} {...{ project, open, t }} />
      <IndentForm
        key={"form" + project}
        {...{ project, actor, go, t }}
        close={back}
        done={open}
      />
    </div>
  );
}
// A line of the purchase plan is raised as it stands.
function FromPlan({ project, open, t }) {
  const { data } = useServerData(true, "proc/indents/search", "", {
      projectId: project,
      kind: "plan",
    }),
    { busy, send, error } = useSend("proc/indents", t);
  if (!data?.length) return null;
  return (
    <form
      className="panel padBox fields finForm"
      onSubmit={(e) => {
        e.preventDefault();
        const { line } = Object.fromEntries(new FormData(e.currentTarget));
        send("", "POST", { planLineId: line }, open);
      }}
    >
      <label className="wide">
        {t("From the purchase plan")}
        <select name="line">
          {data.map((l) => (
            <option key={l.id} value={l.id}>
              {l.item} · {quantity(l.quantityMilli, l.unit)} · {l.reference}
            </option>
          ))}
        </select>
      </label>
      {error && <div className="wide">{error}</div>}
      <div className="wide finButtons">
        <button disabled={busy}>{t("Raise indent")}</button>
      </div>
    </form>
  );
}
const blank = () => ({ key: crypto.randomUUID(), quantity: "", unit: "" });
const ready = (l) =>
  l.wbsCode && (l.itemCode || l.requestId) && Number(l.quantity) > 0 && l.unit;
function IndentForm({
  project,
  indent = undefined,
  actor,
  go,
  t,
  close,
  done,
}) {
  const { busy, send, error } = useSend("proc/indents", t),
    phone = usePhone();
  const [lines, change] = useState(() =>
    indent
      ? indent.lines.map((l) => ({
          ...l,
          key: l.id,
          requestId: l.request?.id,
          quantity: String(l.quantityMilli / 1000),
          rate: l.inBudget ? "" : String(l.ratePaise / 100),
        }))
      : [blank()],
  );
  const set = (key, next) =>
    change((all) => all.map((l) => (l.key === key ? { ...l, ...next } : l)));
  function save(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    send(
      indent ? "/" + indent.id : "",
      indent ? "PATCH" : "POST",
      {
        ...(indent ? { version: indent.version } : { projectId: project }),
        needBy: f.needBy,
        purpose: f.purpose,
        lines: lines.map((l) => ({
          id: l.id,
          wbsCode: l.wbsCode,
          itemCode: l.itemCode || undefined,
          requestId: l.itemCode ? undefined : l.requestId,
          quantityMilli: milli(l.quantity),
          unit: l.unit,
          ratePaise: l.inBudget
            ? undefined
            : Math.round(Number(l.rate || 0) * 100),
        })),
      },
      done,
    );
  }
  const buttons = [
    <button key="close" type="button" onClick={close}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      className="primary"
      form="indent"
      disabled={busy || !lines.every(ready)}
    >
      {t("Save")}
    </button>,
  ];
  return (
    <form id="indent" className="procForm" onSubmit={save}>
      {lines.map((l, i) => (
        <LineFields
          key={l.key}
          {...{ line: l, project, actor, go, t }}
          set={(next) => set(l.key, next)}
          remove={
            lines.length > 1 && !l.plan
              ? () => change(lines.filter((x) => x.key !== l.key))
              : null
          }
          title={t("Line") + " " + (i + 1)}
        />
      ))}
      <div className="panel padBox fields finForm">
        <div className="wide">
          <button
            type="button"
            onClick={() => change([...lines, blank()])}
            disabled={!lines.every(ready)}
          >
            {t("Add a line")}
          </button>
        </div>
        <label>
          {t("Need by")}
          <input
            type="date"
            name="needBy"
            required
            defaultValue={indent?.needBy}
          />
        </label>
        <label>
          {t("Purpose")}
          <input
            name="purpose"
            required
            maxLength={200}
            defaultValue={indent?.purpose}
          />
        </label>
        <small className="wide">
          {t("Photos and drawings are added after you save.")}
        </small>
        {error && <div className="wide">{error}</div>}
        {!phone && <div className="wide finButtons">{buttons}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </form>
  );
}
// Search and choose. The choice stays until it is changed.
export function Finder({
  label,
  value,
  project,
  kind,
  wbsCode = "",
  pick,
  row,
  t,
  source = "proc/indents/search",
}) {
  const [q, type] = useState(""),
    [open, show] = useState(!value);
  const { data } = useServerData(
    open && (kind === "wbs" || !!wbsCode),
    source,
    "",
    { projectId: project, kind, wbsCode, q },
    "",
    true,
  );
  if (value && !open)
    return (
      <div className="wide procChosen">
        <span>
          <small>{label}</small>
          {value}
        </span>
        {pick && (
          <button type="button" onClick={() => show(true)}>
            {t("Change")}
          </button>
        )}
      </div>
    );
  return (
    <div className="wide">
      <label>
        {label}
        <input
          type="search"
          value={q}
          placeholder={t("Search")}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      {data && (
        <ul className="procFound">
          {data.map((r) => {
            const [name, detail] = row(r);
            return (
              <li key={r.code}>
                <button
                  type="button"
                  onClick={() => {
                    pick(r);
                    show(false);
                    type("");
                  }}
                >
                  <b>{name}</b>
                  <small>{detail}</small>
                </button>
              </li>
            );
          })}
          {!data.length && <li>{t("Nothing found")}</li>}
        </ul>
      )}
    </div>
  );
}
function LineFields({ line: l, set, remove, title, project, actor, go, t }) {
  const fixed = !!l.plan;
  return (
    <section aria-label={title} className="panel padBox fields finForm">
      <Finder
        key={"wbs" + l.wbsCode}
        label={t("WBS code")}
        value={l.wbsCode && [l.wbsCode, l.wbsName].filter(Boolean).join(" · ")}
        kind="wbs"
        {...{ project, t }}
        pick={
          fixed
            ? null
            : (r) =>
                set({
                  wbsCode: r.code,
                  wbsName: r.name,
                  itemCode: "",
                  requestId: "",
                  item: "",
                })
        }
        row={(r) => [r.name, [r.code, r.activity].filter(Boolean).join(" · ")]}
      />
      {l.wbsCode && (
        <Finder
          key={"item" + l.wbsCode + (l.itemCode || l.requestId)}
          label={t("Item")}
          value={
            l.item && [l.item, l.itemCode || l.code].filter(Boolean).join(" · ")
          }
          kind="item"
          wbsCode={l.wbsCode}
          {...{ project, t }}
          pick={
            fixed
              ? null
              : (r) =>
                  set({
                    item: r.name,
                    code: r.code,
                    itemCode: r.requestId ? "" : r.code,
                    requestId: r.requestId,
                    unit: r.unit,
                    inBudget: r.state === "In the budget",
                    ratePaise: r.ratePaise ?? 0,
                  })
          }
          row={(r) => [r.name, [r.code, t(r.state)].join(" · ")]}
        />
      )}
      {l.item && (
        <>
          <label>
            {t("Quantity")}
            {l.inBudget && " (" + l.unit + ")"}
            <input
              type="number"
              inputMode="decimal"
              min="0.001"
              step="0.001"
              required
              value={l.quantity}
              onChange={(e) => set({ quantity: e.target.value })}
            />
          </label>
          {!l.inBudget && (
            <>
              <label>
                {t("Unit")}
                <input
                  required
                  maxLength={20}
                  value={l.unit}
                  onChange={(e) => set({ unit: e.target.value })}
                />
              </label>
              <label>
                {t("Expected rate (₹)")}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={l.rate ?? ""}
                  onChange={(e) => set({ rate: e.target.value })}
                />
              </label>
            </>
          )}
          <LiveGate line={l} {...{ project, actor, go, t }} />
        </>
      )}
      {remove && (
        <div className="wide finButtons">
          <button type="button" onClick={remove}>
            {t("Remove")}
          </button>
        </div>
      )}
    </section>
  );
}
// The budget's answer while the quantity is typed. The saved indent asks again.
export function LiveGate({ line: l, project, go, t, stage = "PR" }) {
  const [told, tell] = useState(null);
  const paise = l.inBudget ? l.ratePaise : Number(l.rate || 0) * 100,
    quantityMilli = milli(l.quantity || 0),
    input = l.itemCode &&
      quantityMilli > 0 && {
        projectId: project,
        stage,
        wbsCode: l.wbsCode,
        item: l.budgetItem ?? l.item,
        unit: l.unit,
        quantityMilli,
        amountPaise: Math.round((quantityMilli * paise) / 1000),
      },
    key = JSON.stringify(input);
  useEffect(() => {
    const body = JSON.parse(key);
    if (!body) return;
    let current = true;
    const timer = setTimeout(
      () =>
        api("bud/check", { method: "POST", body, key: crypto.randomUUID() })
          .then((answer) => current && tell({ key, answer }))
          .catch(() => current && tell(null)),
      500,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);
  if (!l.itemCode)
    return (
      <p className="wide procGate" data-tone="Waiting">
        {t("Waiting for the item code")}
      </p>
    );
  if (told?.key !== key) return null;
  const { answer } = told;
  return (
    <div
      className="wide procGate"
      role="status"
      data-tone={answer.blocked ? "Late" : "Done"}
    >
      <b>{t(gateWords(answer, { item: l.item, unit: l.unit }))}</b>
      {answer.blocked && (
        <ReviseBudget
          revision={{ ...answer, item: l.budgetItem ?? l.item }}
          {...{ project, go, t }}
        />
      )}
    </div>
  );
}
function Indent({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [editing, edit] = useState(false),
    { busy, send, error: refused } = useSend("proc/indents", t);
  const { data, error } = useServerData(
    true,
    "proc/indents/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const back = () => go(indentsPath, "All", "", scope);
  if (!data) return <Shell title={t("Indents")} {...{ back, error, t }} />;
  const reload = () => {
    edit(false);
    refresh((n) => n + 1);
  };
  if (editing)
    return (
      <div className="finMaster procPage">
        <PageHeader
          t={t}
          title={data.reference}
          parent={t("Indents")}
          back={() => edit(false)}
        />
        <IndentForm
          {...{ project: data.project, indent: data, actor, go, t }}
          close={() => edit(false)}
          done={reload}
        />
      </div>
    );
  const change = data.canEdit && (
    <button key="edit" onClick={() => edit(true)}>
      {t("Change")}
    </button>
  );
  // A returned indent is sent again from its approval panel.
  const submit = data.canEdit && data.state !== "RETURNED" && (
    <button
      key="submit"
      className="primary"
      disabled={busy || !data.canSubmit}
      onClick={() => send("/" + data.id + "/submit", "POST", {}, reload)}
    >
      {t("Submit")}
    </button>
  );
  const link = (path, { id, reference }) =>
    hasPath(path) ? (
      <button
        key={reference}
        type="button"
        className="finLink"
        onClick={() => go(path, "All", id, data.project)}
      >
        {reference}
      </button>
    ) : (
      <span key={reference}>{reference}</span>
    );
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={t("Indents")}
        back={back}
        status={t(data.label)}
        primary={submit}
        secondary={!phone && change}
        phoneAction
      />
      {refused}
      <dl className="panel padBox finDimensions">
        {[
          ["Purpose", data.purpose],
          ["Raised by", data.raisedBy],
          ["Need by", fullDate(data.needBy)],
          ["Amount at budget rate", cash(data.amountPaise)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {data.lines.map((l) => (
        <Line
          key={l.id}
          {...{ l, data, busy, link, go, t }}
          split={() =>
            send(
              "/" + data.id + "/split",
              "POST",
              { lineId: l.id, qtyNow: l.splitMilli },
              reload,
            )
          }
        />
      ))}
      {actor.permissions.includes("core.file.view") && (
        <section className="panel padBox">
          <h2>{t("Photos and drawings")}</h2>
          <RecordFiles
            actor={actor}
            entityType="proc_indents"
            entityId={data.id}
            projectId={data.project}
            language={actor.language}
            canAttach={data.canEdit}
          />
        </section>
      )}
      {data.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={indentType}
            docId={data.id}
            language={actor.language}
            onChange={reload}
          />
        </section>
      )}
      {phone && data.canEdit && (
        <PhoneActionBar t={t}>
          {change}
          {submit}
        </PhoneActionBar>
      )}
    </div>
  );
}
function Line({ l, data, busy, split, link, go, t }) {
  const stopped = l.gateResult === "Blocked",
    others = l.split.filter((i) => i.id !== data.id);
  return (
    <section className="panel padBox procLine">
      <header>
        <b>{l.item}</b>
        <span>{quantity(l.quantityMilli, l.unit)}</span>
      </header>
      <small>
        {[l.wbsCode, l.itemCode ?? l.request?.code, l.costCode]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <div className="procPapers">
        <span>
          {cash(l.amountPaise)} · {cash(l.ratePaise)} / {l.unit}
        </span>
        {l.plan && link(plansPath, { id: l.planId, reference: l.plan })}
        {others.map((i) => link(indentsPath, i))}
        {l.rfqs.map((r) => link("/proc/rfqs", r))}
        {l.orders.map((o) => link(ordersPath, o))}
      </div>
      <div
        className="procGate"
        data-tone={!l.itemCode ? "Waiting" : stopped ? "Late" : "Done"}
      >
        <b>{t(l.gateWords)}</b>
        {l.request && (
          <small>
            {l.request.code} · {t("Checking with")} {l.request.with}
          </small>
        )}
        {!stopped && l.leftAfterMilli !== null && (
          <small>
            {t("Left after this")}: {quantity(l.leftAfterMilli, l.unit)} ·{" "}
            {cash(l.leftAfterPaise)}
          </small>
        )}
        {stopped && (
          <div className="finButtons">
            {l.splitMilli > 0 && (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={split}
              >
                {t("Raise now")}: {quantity(l.splitMilli, l.unit)}
              </button>
            )}
            <ReviseBudget
              revision={l.revision}
              project={data.project}
              go={go}
              t={t}
            />
          </div>
        )}
        {stopped && l.revision && !l.revision.canAmend && (
          <small>{t("Project controls can revise the budget.")}</small>
        )}
      </div>
    </section>
  );
}
