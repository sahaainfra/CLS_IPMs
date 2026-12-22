import { useState } from "react";
import { api } from "../../platform/api/client";
import { StepBar } from "../../platform/workdesk/StepBar";
import { documentPage, steps } from "../../../shared/projectPages";
import { money } from "./labels";
const scaled = (v, scale) => Math.round(Number(v) * scale);
const quantity = (v = 1000) => v / 1000;
export function Editor({
  kind,
  t,
  projects,
  initial,
  cancel,
  saved,
  sourceId,
}) {
  const [project, choose] = useState(
      initial?.projectId || projects[0].projectId,
    ),
    [part, step] = useState(0);
  const p = projects.find((r) => r.projectId === project);
  const [lines, setLines] = useState(initial?.lines || [{}]);
  const [key, renew] = useState(() => crypto.randomUUID()),
    [busy, wait] = useState(false),
    [error, show] = useState("");
  const wizard = kind === "SETUP",
    master = ["WBS", "SITE"].includes(kind),
    creating = kind === "PROJECT";
  const source = initial?.sourceId ?? sourceId;
  function input(label, name, v = undefined, type = "text", props = {}) {
    return (
      <label>
        {t(label)}
        <input
          type={type}
          name={name}
          required
          maxLength={200}
          defaultValue={v ?? ""}
          {...props}
        />
      </label>
    );
  }
  function select(label, name, options, v = undefined, placeholder = "") {
    return (
      <label>
        {t(label)}
        <select name={name} required={!placeholder} defaultValue={v ?? ""}>
          <option value="">{t(placeholder || "Select")}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title || o.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function submit(e) {
    e.preventDefault();
    if (wizard && part === 0) {
      step(1);
      return;
    }
    const f = new FormData(e.currentTarget),
      b = /** @type {Record<string,unknown>} */ (Object.fromEntries(f));
    b.projectId = project;
    if (initial) Object.assign(b, { id: initial.id, version: initial.version });
    if (kind === "WBS") {
      b.weight = b.weight !== "" ? Number(b.weight) : undefined;
      b.isControlAccount = !!b.isControlAccount;
      if (!b.code) delete b.code;
    }
    if (kind === "TEAM")
      b.title = p.owners.find((o) => o.id === b.ownerId)?.name;
    if (kind === "LAYER")
      Object.assign(b, {
        fromM: +b.fromM,
        toM: +b.toM,
        percent: +b.percent,
        visible: b.visible === "on",
      });
    if (kind === "RISK")
      Object.assign(b, {
        impact: Number(b.impact),
        likelihood: Number(b.likelihood),
      });
    if (b.stage) Object.assign(b, { stage: Number(b.stage) });
    if (b.amount) Object.assign(b, { amountPaise: scaled(b.amount, 100) });
    if (b.quantity)
      Object.assign(b, { quantityMilli: scaled(b.quantity, 1000) });
    if (wizard)
      Object.assign(b, {
        planned: Number(b.planned),
        billed: Number(b.billed),
        done: Number(b.done),
        weightMilli: scaled(b.weight, 1000),
      });
    if (kind === "VERSION")
      b.lines = lines.map((_, i) => ({
        wbsId: b["wbs" + i],
        siteId: b["location" + i],
        unit: b["unit" + i],
        quantityMilli: scaled(b["quantity" + i], 1000),
        ratePaise: scaled(b["rate" + i], 100),
      }));
    if (creating)
      Object.assign(b, {
        name: b.title,
        work: b.description,
        done: 0,
        wbs: [b.first],
        valuePaise: b.amountPaise,
      });
    wait(true);
    try {
      const result = await api(
        creating ? "proj/projects" : documentPage(kind).path.slice(1),
        { method: "POST", body: b, key },
      );
      saved(result.id, creating ? b.code : project);
    } catch (err) {
      show(
        err.status === 409
          ? "Check latest version"
          : err.status === 403
            ? "No access"
            : err.status === 422
              ? err.message
              : "Check the fields and try again",
      );
      wait(false);
    }
  }
  const change = () => {
    renew(crypto.randomUUID());
    show("");
  };
  return (
    <form
      onSubmit={submit}
      onChange={change}
      className="panel padBox stack projEditor"
    >
      <h2>
        {t(
          initial
            ? "Edit"
            : kind === "MILESTONE"
              ? "New milestone"
              : creating
                ? "New project"
                : "New",
        )}
      </h2>
      {wizard && (
        <StepBar steps={["Project", "Progress"].map(t)} current={part} />
      )}
      <div key={project} hidden={part !== 0}>
        <div className="projFields">
          {!creating && (
            <label>
              {t("Project")}
              <select
                value={project}
                disabled={!!initial}
                onChange={(e) => {
                  choose(e.target.value);
                  setLines([{}]);
                }}
              >
                {projects.map((x) => (
                  <option key={x.projectId} value={x.projectId}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {creating && input("Project code", "code")}
          {kind !== "TEAM" &&
            input("Title", "title", initial?.title ?? (wizard ? p.name : ""))}
          {kind === "TEAM" &&
            input("Responsibility", "category", initial?.category)}
          {kind === "STAKEHOLDER" && (
            <>
              {input("Organisation", "organisation", initial?.organisation)}
              {input("Role", "category", initial?.category)}
              {input("Contact", "contact", initial?.contact)}
            </>
          )}
          {kind === "MEETING" && (
            <>
              {input("Venue", "venue", initial?.venue)}
              {input("Attendees", "attendees", initial?.attendees)}
              <label>
                {t("Minutes")}
                <textarea
                  rows={3}
                  required
                  name="minutes"
                  maxLength={200}
                  defaultValue={initial?.minutes}
                />
              </label>
            </>
          )}
          {kind === "ACTION" &&
            select("Approved meeting", "sourceId", p.sources, source)}
          {["TEAM", "MEETING", "STAKEHOLDER", "ACTION"].includes(kind) &&
            select(
              kind === "TEAM"
                ? "Member"
                : kind === "MEETING"
                  ? "Chair"
                  : "Owner",
              "ownerId",
              p.owners,
              initial?.ownerId,
            )}
          {kind === "RISK" && (
            <>
              {select(
                "Type",
                "type",
                ["Risk", "Opportunity"].map((id) => ({ id, title: t(id) })),
                initial?.type ?? "Risk",
              )}
              {["likelihood", "impact"].map((name, i) => (
                <div key={name}>
                  {input(
                    i ? "Impact (1–5)" : "Likelihood (1–5)",
                    name,
                    initial?.[name] ?? 1,
                    "number",
                    { min: 1, max: 5 },
                  )}
                </div>
              ))}
              {input("Response", "response", initial?.response)}
            </>
          )}
          {!master &&
            input(
              "Description",
              "description",
              initial?.description ?? (wizard ? p.work : ""),
            )}
          {!master &&
            !creating &&
            input(
              kind === "MEETING"
                ? "Meeting date"
                : kind === "TEAM"
                  ? "Assigned until"
                  : "Due",
              "due",
              initial?.due ?? p.end,
              "date",
            )}
          {creating && (
            <>
              {input("Client", "client")}
              {input("Location", "place")}
              {input("Site", "site")}
              {input("Store", "store")}
              {input("WBS item", "first")}
              {input("Start", "startDate", "", "date")}
              {input("End", "endDate", "", "date")}
            </>
          )}
          {(kind === "AWARD" || creating) &&
            input(
              "Contract value (₹)",
              "amount",
              initial ? initial.amountPaise / 100 : p.report.contract / 100,
              "number",
              { step: "0.01", min: "0.01" },
            )}
          {(kind === "PACK" || wizard) &&
            select(
              "Source",
              "sourceId",
              p.sources,
              source,
              wizard ? "No award" : "",
            )}
          {kind === "WBS" && (
            <>
              {!initial &&
                input("WBS code", "code", "", "text", {
                  required: false,
                  maxLength: 40,
                })}
              {input("Weight", "weight", initial?.weight, "number", {
                required: false,
                min: 0,
                max: 100,
                step: 0.01,
              })}
              {input("Discipline", "discipline", initial?.discipline, "text", {
                required: false,
              })}
              <label className="projCheck">
                <input
                  type="checkbox"
                  name="isControlAccount"
                  defaultChecked={initial?.controlAccount}
                />
                {t("Control account")}
              </label>
              {select(
                "Parent",
                "parentId",
                p.wbs.filter((w) => w.id !== initial?.id),
                initial?.parentId,
                "No parent",
              )}
              {input("Drawing", "drawing", initial?.drawing, "text", {
                required: false,
              })}
            </>
          )}
          {kind === "PACKAGE" && (
            <>
              {select("WBS item", "wbsId", p.wbs, initial?.wbsId)}
              {select("Location", "siteId", p.sites, initial?.siteId)}
              {input(
                "Quantity",
                "quantity",
                quantity(initial?.quantityMilli),
                "number",
                { min: 0.001, step: 0.001 },
              )}
              {input("Unit", "unit", initial?.unit ?? "m³")}
            </>
          )}
          {kind === "LAYER" && (
            <>
              {select("Location", "siteId", p.sites, initial?.siteId)}
              {input("From (m)", "fromM", initial?.fromM ?? 0, "number", {
                min: 0,
              })}
              {input("To (m)", "toM", initial?.toM, "number", { min: 1 })}
              {input("Work done (%)", "percent", initial?.percent, "number", {
                min: 0,
                max: 100,
              })}
              <label className="projCheck">
                <input
                  type="checkbox"
                  name="visible"
                  defaultChecked={initial?.visible ?? true}
                />
                {t("Visible")}
              </label>
            </>
          )}
          {["MILESTONE", "CHANGE", "RISK", "ISSUE"].includes(kind) && (
            <>
              {input("Category", "category", initial?.category)}
              {select("Owner", "ownerId", p.owners, initial?.ownerId)}
            </>
          )}
          {["MILESTONE", "CHANGE", "RISK", "PACKAGE"].includes(kind) &&
            select(
              "Stage",
              "stage",
              steps.map((title, id) => ({ title: t(title), id })),
              initial?.stage ?? 0,
            )}
        </div>
        {kind === "VERSION" &&
          lines.map((l, i) => (
            <div
              className="panel padBox projFields"
              key={l.key ?? l.wbsId ?? "first"}
            >
              {select("WBS item", "wbs" + i, p.wbs, l.wbsId)}
              {select(
                "Location",
                "location" + i,
                p.sites,
                l.siteId,
                "Unmapped",
              )}
              {input(
                "Quantity",
                "quantity" + i,
                quantity(l.quantityMilli),
                "number",
                { min: 0.001, step: 0.001 },
              )}
              {input("Unit", "unit" + i, l.unit ?? "lot")}
              {input(
                "Rate (₹)",
                "rate" + i,
                l.ratePaise ? l.ratePaise / 100 : "",
                "number",
                { step: 0.01, min: 0.01 },
              )}
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    change();
                    setLines(lines.filter((item) => item !== l));
                  }}
                >
                  {t("Remove")}
                </button>
              )}
            </div>
          ))}
        {kind === "VERSION" && lines.length < p.wbs.length && (
          <button
            type="button"
            onClick={() => {
              change();
              setLines([...lines, { key: crypto.randomUUID() }]);
            }}
          >
            {t("Add line")}
          </button>
        )}
      </div>
      {wizard && part === 1 && (
        <>
          <b>
            {p.name} · {money(p.report.contract)}
          </b>
          <div className="projFields">
            {input(
              "Reporting date",
              "asOf",
              initial?.asOf ?? p.report.asOf,
              "date",
            )}
            {["planned", "done", "billed"].map((key, i) => (
              <div key={key}>
                {input(
                  ["Planned", "Actual", "Billed"][i],
                  key,
                  initial?.[key] ?? p.report[key] ?? 0,
                  "number",
                  { min: 0, max: 100 },
                )}
              </div>
            ))}
            {input(
              "Work units",
              "weight",
              quantity(initial?.weightMilli ?? p.report.weightMilli),
              "number",
              { min: 0.001, step: 0.001 },
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <div className="chips">
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
        {part === 1 && (
          <button type="button" onClick={() => step(0)}>
            {t("Back")}
          </button>
        )}
        <button className="primary" disabled={busy}>
          {t(
            wizard && part === 0
              ? "Continue"
              : master || creating
                ? "Save"
                : "Save draft",
          )}
        </button>
      </div>
    </form>
  );
}
