import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { sourceOf } from "../../platform/rates/rateSources";
import { estText } from "./labels";
import { Actions, Pending, rupees, useWrite, num } from "./common";
import { comparedWith, SchedulePicker } from "../mdm/SchedulePicker";
import { OhpLines, OhpPick, ohpBody } from "./OhpLines";
import "./pricing.css";
const labels = {
  utilities: "Water and electricity",
  overhead: "Overhead",
  profit: "Profit",
  contingency: "Contingency",
  insurance: "Insurance",
  escalation: "Escalation",
};
export function Field({ label, value, onChange, factor = 0, options = null }) {
  const props = {
    value: factor ? value / factor : (value ?? ""),
    onChange: (e) =>
      onChange(
        factor ? Math.round(Number(e.target.value) * factor) : e.target.value,
      ),
  };
  return (
    <label>
      {label}
      {options ? (
        <select {...props}>
          {options.map((v) => (
            <option key={v.id ?? v} value={v.id ?? v}>
              {v.name ?? v}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...props}
          type={factor ? "number" : "text"}
          min={factor ? 0 : undefined}
          step={factor ? 1 / factor : undefined}
        />
      )}
    </label>
  );
}
export function LineEditor({ lines, library, onChange, t, type }) {
  const options = library.filter((x) => !type || x.type === type);
  const choose = (x) => ({
    type: x?.type || type || "OTHER",
    label: x?.name || "",
    unit: x?.unit || "",
    rateId: x?.id || null,
    ratePaise: x?.ratePaise || 0,
    quantityMilli: 1000,
    waste: 0,
    source: x?.source || "Typed",
  });
  return (
    <>
      {lines.map((l, i) => {
        if (
          type &&
          (type === "OTHER"
            ? ["MATERIAL", "LABOUR", "PLANT_CONCRETE", "EQUIPMENT"].includes(
                l.type,
              )
            : type !== l.type)
        )
          return null;
        const update = (fields) =>
          onChange(lines.map((x, j) => (i === j ? { ...x, ...fields } : x)));
        const field = (label, key, factor = 0) => (
          <Field
            label={t(label)}
            value={l[key]}
            factor={factor}
            onChange={(v) =>
              update({
                [key]: v,
                ...(key === "ratePaise"
                  ? { rateId: null, source: "Typed", sourceKind: null }
                  : {}),
              })
            }
          />
        );
        return (
          <div className="stack priceLine" key={i} id={"line" + i}>
            <div className="estLine">
              <b>
                {l.label} · {l.unit}
              </b>
              <b>{l.amount != null && rupees(l.amount)}</b>
            </div>
            <small>
              {sourceOf(l).label} · {l.level} {l.month}{" "}
              {l.gst != null && " · GST " + l.gst + "% · " + rupees(l.gross)}
            </small>
            <label>
              {t("Rate library")}
              <select
                value={l.rateId || ""}
                onChange={(e) =>
                  update(
                    e.target.value
                      ? choose(library.find((x) => x.id === e.target.value))
                      : { rateId: null, source: "Typed" },
                  )
                }
              >
                <option value="">{t("Typed")}</option>
                {options.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {rupees(x.ratePaise)} / {x.unit}
                    {x.current ? " → " + rupees(x.current) : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="priceFields">
              {!l.rateId && (
                <>
                  {field("Description", "label")}
                  {field("Unit", "unit")}
                </>
              )}
              {field("Quantity", "quantityMilli", 1000)}
              {field("Wastage %", "waste", 1000)}
              {field("Rate", "ratePaise", 100)}
            </div>
            {!l.ratePaise && (
              <p>
                {t("No library rate. Type a rate or put one in the library.")}
              </p>
            )}
            <button onClick={() => onChange(lines.filter((_, j) => i !== j))}>
              {t("Remove")}
            </button>
          </div>
        );
      })}
      <button onClick={() => onChange([...lines, choose(options[0])])}>
        {t(
          {
            MATERIAL: "Add material",
            PLANT_CONCRETE: "Add plant concrete",
            EQUIPMENT: "Add machine",
            LABOUR: "Add labour",
          }[type] || "Add line",
        )}
      </button>
    </>
  );
}
export default function Builder({ actor, record, go }) {
  const [rev, refresh] = useState(0),
    t = estText(actor.language);
  const path = "/mdm/rate-analyses/" + record.id;
  const { data, error } = useServerData(
    actor.userId,
    path.slice(1) + "/builder",
    record.project,
    undefined,
    String(rev),
  );
  const [starting, setStarting] = useState(record.id === "new");
  const [draft, set] = useState(null),
    [dirty, mark] = useState(false);
  const { save, busy, error: problem } = useWrite(t);
  if (!data || error)
    return <Pending error={error} reload={() => refresh(rev + 1)} t={t} />;
  const d = draft || data,
    p = record.project;
  const change = (fields) => {
    set({ ...d, ...fields });
    mark(true);
  };
  const field = (label, key, factor = 0, options = null) => (
    <Field
      label={t(label)}
      value={d[key] ?? (factor ? 0 : "")}
      onChange={(v) => change({ [key]: v })}
      factor={factor}
      options={options}
    />
  );
  const base = "/mdm/rate-analyses",
    url = base + "/" + (d.id || "new");
  const body = Object.fromEntries(
    [
      "version",
      "title",
      "region",
      "day",
      "basisMilli",
      "workItem",
      "workItemId",
      "scope",
      "gstTreatment",
      "gstCode",
      "template",
      "sorId",
      "sorPlace",
      "costIndex",
      "level",
      "cityCode",
      "lines",
      ...Object.keys(labels),
    ].map((k) => [k, d[k]]),
  );
  body.projectId = p;
  body.unit = d.unitName;
  Object.assign(body, ohpBody(d));
  const receive = (x) => {
    set(x);
    mark(false);
  };
  const start = (x) =>
    save(
      base + "/start",
      { ...x, projectId: p, day: d.day, region: d.region },
      receive,
    );
  const open = (x) => {
    set(null);
    mark(false);
    refresh(rev + 1);
    go("/admin/rate-analyses/analysis", "All", x.id, p);
  };
  return (
    <>
      <div className="heading raBuilderHeading">
        <b hidden={record.id !== "new" && !draft && !d.template}>
          {d.code} · {t("v")}{d.revision} · {t(d.state)}
          {d.template && " · " + d.template}
        </b>
        {record.id === "new" && (
          <button onClick={() => window.print()}>{t("Print")}</button>
        )}
      </div>
      {actor.permissions.includes("mdm.analyse.edit") && (
        <details
          className="panel priceStart"
          open={record.id === "new" && !draft}
          onToggle={(e) => setStarting(e.currentTarget.open)}
        >
          <summary>{t("Start from")}</summary>
          {starting && (
            <div className="priceFields">
              {[
                ["template", "A template", d.templates],
                ["bill", "Bill of resources", d.copies.map((x) => x.workItem)],
                [
                  "copyId",
                  "Copy an analysis",
                  d.copies.map((x) => ({
                    id: x.id,
                    name: x.code + " · " + x.title,
                  })),
                ],
              ].map(([key, label, options]) => (
                <Field
                  key={key}
                  label={t(label)}
                  value=""
                  options={["", ...options]}
                  onChange={(v) => v && start({ [key]: v })}
                />
              ))}
            </div>
          )}
        </details>
      )}
      {d.canEdit && (
        <div className="priceFields">
          {field("Title", "title")}
          {field("Item Master", "workItemId", 0, [
            "",
            ...d.masters.map((x) => ({
              id: x.id,
              name: x.code + " · " + x.name,
            })),
          ])}
          {!d.workItemId && field("Work item", "workItem")}
          {field("Basis", "basisMilli", 1000)}
          {field("Unit", "unitName")}
          {field("Region", "region")}
          {field("Scope", "scope", 0, [
            "Project",
            "Standard library",
            "Variation",
          ])}
          {field("Level", "level", 0, ["PROJECT", "CITY", "STATE", "CENTRAL"])}
          {field("City", "cityCode")}
          <label>
            {t("Effective date")}
            <input
              type="date"
              value={d.day}
              onChange={(e) =>
                change({
                  day: e.target.value,
                  // A new analysis takes the profile in force on its day.
                  ...(!d.id && { ohpDefault: true }),
                })
              }
            />
          </label>
          {field("GST", "gstTreatment", 0, ["CREDIT", "LOAD"])}
          {field("Output GST", "gstCode", 0, [
            "",
            ...d.taxes.map((x) => ({
              id: x.code,
              name: x.code + " · " + x.rate + "%",
            })),
          ])}
          {field("Schedule of rates", "sorId", 0, [
            "",
            ...d.sor.map((x) => ({
              id: x.id,
              name: [x.edition, x.year, x.code, x.unit].join(" · "),
            })),
            // An item of the company's schedules is found by its words.
            ...(d.sorId && !d.sor.some((x) => x.id === d.sorId)
              ? [
                  {
                    id: d.sorId,
                    name:
                      d.compared?.id === d.sorId
                        ? [
                            d.compared.edition,
                            d.compared.year,
                            d.compared.code,
                            d.compared.unit,
                          ].join(" · ")
                        : t("Recalculate to see it"),
                  },
                ]
              : []),
          ])}
          {d.companySchedules && (
            <SchedulePicker
              actor={actor}
              chosen={d.compared?.id === d.sorId ? d.compared : null}
              place={d.sorPlace}
              choose={change}
            />
          )}
          {/* The index of a company schedule comes from its place and date. */}
          {(!d.sorId || d.sor.some((x) => x.id === d.sorId)) &&
            field("Cost index %", "costIndex", 1000)}
        </div>
      )}
      <div className="priceColumns">
        <div className="stack">
          {d.parts.map((part) => (
            <details
              className="panel padBox"
              key={part.type}
              open={d.canEdit || part.amount > 0}
            >
              <summary>
                <b>
                  {t(part.label)} · {part.share}%
                </b>
                <b>{rupees(part.amount)}</b>
              </summary>
              {d.canEdit ? (
                <LineEditor
                  lines={d.lines}
                  type={part.type}
                  library={d.library}
                  t={t}
                  onChange={(lines) => change({ lines })}
                />
              ) : (
                d.lines.map(
                  (l, i) =>
                    (part.type === l.type ||
                      (part.type === "OTHER" &&
                        ["TRANSPORT", "SUBCONTRACT"].includes(l.type))) && (
                      <div key={i} id={"line" + i} className="priceLine">
                        <div className="estLine">
                          <b>{l.label}</b>
                          <b>{rupees(l.amount)}</b>
                        </div>
                        {num(l.quantityMilli / 1000)} {l.unit} +{" "}
                        {l.waste / 1000}% × {rupees(l.ratePaise)}
                        <p>
                          {sourceOf(l).label} {l.region} {l.month}{" "}
                          {l.gst != null &&
                            " · GST " + l.gst + "% · " + rupees(l.gross)}
                        </p>
                      </div>
                    ),
                )
              )}
              {part.type === "MATERIAL" && (
                <small>
                  {t(
                    d.gstTreatment === "CREDIT"
                      ? "Input credit excludes GST from cost. Confirm with tax adviser."
                      : "GST included in material cost",
                  )}
                </small>
              )}
            </details>
          ))}
        </div>
        <aside className="stack">
          <section className="panel padBox stack">
            <h2>{t("Before releasing")}</h2>
            {d.checks.map((c) => (
              <button
                key={c.index}
                onClick={() =>
                  document
                    .getElementById("line" + c.index)
                    ?.scrollIntoView({ block: "center" })
                }
              >
                {c.label} · {t(c.reason)}
              </button>
            ))}
            <small>
              {t("Calculated")} ·{" "}
              {new Date(d.calculatedAt).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              {t("IST")}
            </small>
          </section>
          <section className="panel padBox stack">
            <h2>{t("How the rate is made")}</h2>
            <b>
              {t("Direct cost")} · {rupees(d.direct)}
            </b>
            {d.ohp && <OhpLines {...{ d, t, change }} />}
            {!d.ohp && <OhpPick {...{ d, t, change }} />}
            {!d.ohp && d.extras.map(({ key, amount }) => (
              <div className="estLine" key={key}>
                {d.canEdit ? (
                  field(labels[key] + " %", key, 1000)
                ) : (
                  <span>
                    {t(labels[key])} · {(d[key] || 0) / 1000}%
                  </span>
                )}
                <span>{rupees(amount)}</span>
              </div>
            ))}
            <b>
              {t("Rate for the basis")} · {rupees(d.total)}
            </b>
            <strong className="priceNote">
              {t("Unit rate")} / {d.unitName} · {rupees(d.unit)}
            </strong>
            {d.gross != null && <b>{t("GST")} · {rupees(d.gross)}</b>}
            {d.difference != null && (
              <span>
                {t("SOR")} · {comparedWith(d.compared, t)} · {d.difference}%{" "}
                {Math.abs(d.difference) > 15 && t("Check")}
              </span>
            )}
            <small>
              {d.ohp?.code ?? t("Profile")} {t("v")}
              {d.profileVersion || "—"} · {t(d.gstTreatment)}
            </small>
            {dirty && (
              <p role="status">{t("Recalculate to refresh amounts")}</p>
            )}
          </section>
          <div className="panel padBox">
            {t("It goes for approval")} ·{" "}
            {d.chain.map((x) => [x.label, x.name].join(" · ")).join(" → ")}
          </div>
        </aside>
      </div>
      {problem}
      <Actions>
        {d.canAmend && (
          <button
            disabled={busy}
            onClick={() => save(url + "/amend", body, open)}
          >
            {t("New version")}
          </button>
        )}
        {d.canEdit && (
          <>
            <button
              disabled={busy}
              onClick={() => save(url + "/recalculate", body, receive)}
            >
              {t("Recalculate")}
            </button>
            <button
              disabled={busy}
              className="primary"
              onClick={() =>
                save(d.id ? url : base, body, open, d.id ? "PUT" : "POST")
              }
            >
              {t("Save")}
            </button>
          </>
        )}
        {d.canSubmit && d.id && (
          <button
            disabled={dirty || busy}
            onClick={() => save(url + "/submit", body, open)}
          >
            {t("Send for approval")}
          </button>
        )}
      </Actions>
    </>
  );
}
