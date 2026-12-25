import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  openingPath,
  optionsPath,
  taxBases,
  taxKinds,
  taxLevels,
} from "../../../shared/subcontracts";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today.js";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { ProjectChoice } from "./parts";
import { percent, subText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./subcontracts.css";
const views = {
  "": "Options",
  taxes: "Taxes and levies",
  settings: "Settings",
};
// A value of the register in words.
const shown = (o, v, t) =>
  v === null || v === undefined
    ? t("Not set")
    : typeof v === "boolean"
      ? t(v ? "On" : "Off")
      : {
          SWITCH: () => t(v ? "On" : "Off"),
          PERCENT: () => percent(v),
          DAYS: () => v + " " + t("days"),
          RUPEES: () => cash(v),
          SECTION: () => v,
        }[o.unit]();
export default function Options({ actor, route, go, scope }) {
  const t = subText(actor.language),
    view = Object.hasOwn(views, route.q ?? "") ? (route.q ?? "") : "";
  const [chosen, choose] = useState(""),
    [version, refresh] = useState(0),
    [who, narrow] = useState(""),
    [sheet, open] = useState(null);
  const projectId = scope === "all" ? chosen || "all" : scope,
    [kind, id] = who.split(":");
  const options = useServerData(
      true,
      "ctr/options",
      "",
      { projectId },
      String(version),
      true,
    ),
    taxes = useServerData(
      view === "taxes",
      "ctr/tax-lines",
      "",
      { projectId, ...(id && { [kind]: id }) },
      String(version),
      true,
    );
  const data = options.data,
    error = options.error || (view === "taxes" && taxes.error),
    title = t("Options and taxes"),
    back = () => go(openingPath, "All", "", scope);
  if (!data || (view === "taxes" && !taxes.data))
    return <Shell {...{ title, back, error, t }} />;
  const done = () => {
      open(null);
      refresh((n) => n + 1);
    },
    lines = taxes.data;
  return (
    <div className="finMaster procPage subPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Subcontracts")}
        back={back}
        project={<ProjectChoice {...{ data, scope, choose, t }} />}
        primary={
          view === "taxes" &&
          lines.canChange && (
            <button className="primary" onClick={() => open({ add: true })}>
              {t("Add levy")}
            </button>
          )
        }
      />
      <div className="subTabs" role="group" aria-label={title}>
        {Object.entries(views).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => go(optionsPath, "All", "", scope, { q: key })}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {view === "taxes" ? (
        <>
          <select
            className="subWho"
            aria-label={t("Applies to")}
            value={who}
            onChange={(e) => narrow(e.target.value)}
          >
            <option value="">{t("Every subcontractor of the project")}</option>
            <optgroup label={t("Subcontractor")}>
              {lines.subcontractors.map((r) => (
                <option key={r.id} value={"subcontractorId:" + r.id}>
                  {r.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("Work order")}>
              {lines.workOrders.map((r) => (
                <option key={r.id} value={"workOrderId:" + r.id}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          </select>
          <TaxLines {...{ lines, open, t }} />
        </>
      ) : (
        <Values
          rows={view ? data.settings : data.options}
          can={view ? data.canSet : data.canChange}
          {...{ open, t }}
        />
      )}
      {sheet && (
        <Change
          sheet={sheet}
          projectId={data.project}
          who={id ? { [kind]: id } : {}}
          close={() => open(null)}
          {...{ done, t }}
        />
      )}
    </div>
  );
}
function Values({ rows, can, open, t }) {
  return (
    <ul className="panel procCards">
      {rows.map((o) => (
        <li key={o.key}>
          <div>
            <b>{t(o.label)}</b>
            <span className={"status " + (o.value ? "Done" : "")}>
              {shown(o, o.value, t)}
            </span>
          </div>
          <div>
            <small>
              {t("Default")} {shown(o, o.standard, t)}
              {o.company !== null &&
                " · " + t("Company") + " " + shown(o, o.company, t)}
              {o.project !== null &&
                " · " + t("This project") + " " + shown(o, o.project, t)}
              {o.tax && " · " + t("Confirm with the tax adviser")}
            </small>
            {can && (
              <button type="button" onClick={() => open({ option: o })}>
                {t("Change")}
              </button>
            )}
          </div>
          {o.reason && (
            <small>
              {o.changedBy} · {fullDate(o.changedAt.slice(0, 10))} · {o.reason}
            </small>
          )}
        </li>
      ))}
    </ul>
  );
}
function rateOf(r, t) {
  if (r.rateBp !== null) return percent(r.rateBp);
  if (r.amountPaise !== null) return cash(r.amountPaise);
  if (r.individualBp !== undefined)
    return percent(r.individualBp) + " / " + percent(r.otherBp);
  return t("Not set");
}
function TaxLines({ lines, open, t }) {
  return (
    <ul className="panel procCards">
      {lines.rows.map((r) => (
        <li key={r.code} data-line={r.code}>
          <div>
            <b>
              {t(r.name)}
              <span className="muted"> · {rateOf(r, t)}</span>
            </b>
            <span className={"status " + (r.active ? "Done" : "")}>
              {t(r.active ? "On" : "Off")}
            </span>
          </div>
          <div>
            <small>
              {t(taxKinds[r.kind])} · {t("on")} {t(taxBases[r.base])}
              {r.section &&
                " · " +
                  t("Section") +
                  " " +
                  r.section +
                  (r.section2025 ? " / " + r.section2025 : "")}
              {" · " + t("Set for") + " " + t(taxLevels[r.level])}
              {r.from && " · " + t("From") + " " + fullDate(r.from)}
            </small>
            {lines.canChange && (
              <button type="button" onClick={() => open({ line: r })}>
                {t("Change")}
              </button>
            )}
          </div>
          <small>
            {r.note && t(r.note) + " · "}
            {t("Confirm with the tax adviser")}
          </small>
        </li>
      ))}
    </ul>
  );
}
// Per cent and rupees as typed, in hundredths.
const hundredths = (v) => Math.round(Number(v) * 100);
function Change({ sheet, projectId, who, close, done, t }) {
  const { option: o, line, add } = sheet,
    ref = useRef(null),
    request = useRef(crypto.randomUUID()),
    [level, place] = useState("PROJECT"),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  const isSwitch = o && (!o.unit || o.unit === "SWITCH"),
    label = add ? t("Add levy") : t(o?.label ?? line.name),
    levels = o
      ? ["PROJECT", "COMPANY"]
      : [
          "PROJECT",
          "COMPANY",
          who.subcontractorId && "SUBCONTRACTOR",
          who.workOrderId && "WORK_ORDER",
        ].filter(Boolean),
    own = o && (level === "PROJECT" ? o.project : o.company);
  async function send(path, method, body) {
    lock(true);
    fail("");
    try {
      await api("ctr/" + path, {
        method,
        key: request.current,
        body: { projectId, level, ...body },
      });
      done();
    } catch (x) {
      request.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (o) {
      const value = isSwitch
        ? o.unit
          ? Number(f.value === "on")
          : f.value === "on"
        : o.unit === "SECTION"
          ? String(f.value).trim()
          : o.unit === "DAYS"
            ? Number(f.value)
            : hundredths(f.value);
      return send("options", "PATCH", { key: o.key, value, reason: f.reason });
    }
    const body = {
      ...who,
      reason: f.reason,
      from: f.from,
      ...(f.rate && { rateBp: hundredths(f.rate) }),
      ...(f.amount && { amountPaise: hundredths(f.amount) }),
      ...(f.section && { section: f.section }),
    };
    return add
      ? send("tax-lines", "POST", {
          ...body,
          name: f.name,
          kind: f.kind,
          base: f.base,
        })
      : send("tax-lines/" + encodeURIComponent(line.id), "PATCH", {
          ...body,
          active: f.active === "on",
        });
  }
  return (
    <dialog ref={ref} className="kitSheet" aria-label={label} onClose={close}>
      <div className="heading">
        <h2>{label}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <form className="sheetContents procEnd" onSubmit={submit}>
        <label>
          {t("Applies to")}
          <select value={level} onChange={(e) => place(e.target.value)}>
            {levels.map((key) => (
              <option key={key} value={key}>
                {t(key === "PROJECT" ? "This project" : taxLevels[key])}
              </option>
            ))}
          </select>
        </label>
        {o &&
          (isSwitch ? (
            <Pick
              name="value"
              label="Value"
              value={o.value ? "on" : "off"}
              options={{ on: "On", off: "Off" }}
              t={t}
            />
          ) : (
            <label>
              {t("Value")}
              {{
                PERCENT: " (%)",
                RUPEES: " (₹)",
                DAYS: " (" + t("days") + ")",
              }[o.unit] ?? ""}
              <input
                name="value"
                required
                inputMode={o.unit === "SECTION" ? "text" : "decimal"}
                {...(o.unit !== "SECTION" && {
                  type: "number",
                  min: 0,
                  step: o.unit === "DAYS" ? 1 : 0.01,
                })}
                defaultValue={
                  ["PERCENT", "RUPEES"].includes(o.unit) && o.value !== null
                    ? o.value / 100
                    : (o.value ?? "")
                }
              />
            </label>
          ))}
        {add && (
          <>
            <label>
              {t("Name")}
              <input name="name" required minLength={2} maxLength={60} />
            </label>
            <Pick
              name="kind"
              label="Kind"
              options={taxKinds}
              value="DEDUCT"
              t={t}
            />
            <Pick
              name="base"
              label="Base"
              options={taxBases}
              value="GROSS"
              t={t}
            />
          </>
        )}
        {line && (
          <Pick
            name="active"
            label="Value"
            value={line.active ? "on" : "off"}
            options={{ on: "On", off: "Off" }}
            t={t}
          />
        )}
        {!o && (
          <>
            <label>
              {t("Rate")} (%)
              <input
                name="rate"
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                placeholder={
                  line?.rateBp != null ? String(line.rateBp / 100) : ""
                }
              />
            </label>
            {add && (
              <label>
                {t("Or a fixed amount")} (₹)
                <input
                  name="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                />
              </label>
            )}
            <label>
              {t("Section")}
              <input
                name="section"
                maxLength={60}
                placeholder={line?.section ?? ""}
              />
            </label>
            <label>
              {t("From")}
              <input
                name="from"
                type="date"
                required
                min={todayIST()}
                defaultValue={todayIST()}
              />
            </label>
          </>
        )}
        <label>
          {t("Reason")}
          <textarea
            name="reason"

            rows={2}
            required
            minLength={5}
            maxLength={300}
          />
        </label>
        {!o || o.tax ? (
          <p className="muted">{t("Confirm with the tax adviser")}</p>
        ) : null}
        {error && <p role="alert">{t(error)}</p>}
        <button className="primary" disabled={busy}>
          {t(add ? "Add levy" : "Save")}
        </button>
        {o && own !== null && (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              const form = e.currentTarget.form,
                reason = new FormData(form).get("reason");
              if (String(reason).trim().length < 5)
                return form.reportValidity();
              return send("options", "PATCH", {
                key: o.key,
                value: null,
                reason,
              });
            }}
          >
            {t(level === "PROJECT" ? "Follow the company" : "Use the default")}
          </button>
        )}
      </form>
    </dialog>
  );
}
const Pick = ({ name, label, value, options, t }) => (
  <label>
    {t(label)}
    <select name={name} defaultValue={value}>
      {Object.entries(options).map(([key, word]) => (
        <option key={key} value={key}>
          {t(word)}
        </option>
      ))}
    </select>
  </label>
);
