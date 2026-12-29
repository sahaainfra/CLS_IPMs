import { useState } from "react";
import {
  BadgePercent,
  Calculator,
  FileText,
  Percent,
  ReceiptText,
} from "lucide-react";
import {
  bases,
  bidTypes,
  clientKinds,
  componentKinds,
  financeTerms,
  taxKinds,
  taxWithPercent,
  treatments,
  workedKinds,
} from "../../../shared/ohp";
import { authorityKinds, profileKinds } from "../../../shared/rateSchedules";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import {
  nearly,
  Problem,
  useSend,
  useWaterfall,
  Waterfall,
  worked,
} from "./ohpParts";
const milli = (v) => (v === "" ? null : Math.round(Number(v) * 1000)),
  plain = (v) => (v == null ? "" : String(v / 1000)),
  rupees = (v) => (v === "" ? null : Math.round(Number(v) * 100));
const Pick = ({ label, value, set, list, empty = "", t }) => (
  <label>
    {t(label)}
    <select value={value} onChange={(e) => set(e.target.value)}>
      {empty && <option value="">{t(empty)}</option>}
      {Object.entries(list).map(([k, name]) => (
        <option key={k} value={k}>
          {t(name)}
        </option>
      ))}
    </select>
  </label>
);
const Figure = ({
  label,
  value,
  set,
  unit = "%",
  max = 100,
  step = "0.001",
  ...more
}) => (
  <label>
    {label} ({unit})
    <input
      type="number"
      inputMode="decimal"
      min={0}
      max={max}
      step={step}
      value={value}
      onChange={(e) => set(e.target.value)}
      {...more}
    />
  </label>
);
const noTerms = Object.fromEntries(
  Object.keys(financeTerms).map((k) => [k, ""]),
);
const isPercent = (k) => financeTerms[k][1] === "%";
// Every component stands in the form. An empty percentage leaves its line out.
const startLines = (lines = []) =>
  componentKinds.map((kind, i) => {
    const l = lines.find((x) => x.kind === kind);
    return {
      kind,
      percent: plain(l?.pctMilli),
      basis: l?.basis ?? (i ? "RUNNING" : "DIRECT"),
      mode: l?.mode ?? "PERCENT",
      note: l?.note ?? "",
      terms: l?.workings
        ? Object.fromEntries(
            Object.entries(l.workings).map(([k, v]) => [
              k,
              isPercent(k) ? plain(v) : String(v),
            ]),
          )
        : noTerms,
    };
  });
const sent = (lines) =>
  lines
    .filter((l) => l.mode === "WORKED" || l.percent !== "")
    .map((l) => ({
      kind: l.kind,
      basis: l.basis,
      mode: l.mode,
      note: l.note.trim(),
      ...(l.mode === "PERCENT"
        ? { pctMilli: milli(l.percent) }
        : l.kind === "FINANCE" && {
            workings: Object.fromEntries(
              Object.entries(l.terms).map(([k, v]) => [
                k,
                isPercent(k) ? milli(v) : v === "" ? null : Number(v),
              ]),
            ),
          }),
    }));
// Makes a profile, a new version of one, or corrects a version that is not sent.
export function OhpForm({ d, task, t, close, done }) {
  const old = task !== "new" ? d : null,
    x = old?.appliesTo,
    [lines, setLines] = useState(() => startLines(old?.lines)),
    [scope, setScope] = useState({
      discipline: x?.discipline ?? "",
      bidType: x?.bidType ?? "",
      authorityKind: x?.authorityKind ?? "",
      clientKind: x?.clientKind ?? "",
      from: x?.valueFromPaise == null ? "" : String(x.valueFromPaise / 100),
      to: x?.valueToPaise == null ? "" : String(x.valueToPaise / 100),
    }),
    [taxes, setTaxes] = useState(() =>
      Object.keys(taxKinds).map((kind) => {
        const o = old?.taxes.find((v) => v.kind === kind);
        return {
          kind,
          treatment: o?.treatment ?? "",
          percent: plain(o?.pctMilli),
          state: o?.state ?? "",
          note: o?.note ?? "",
        };
      }),
    ),
    { busy, error, send } = useSend(done),
    ready = sent(lines),
    result = useWaterfall(ready);
  const line = (i, more) =>
      setLines(lines.map((l, n) => (n === i ? { ...l, ...more } : l))),
    tax = (i, more) =>
      setTaxes(taxes.map((v, n) => (n === i ? { ...v, ...more } : v))),
    facts = (key) => (v) => setScope({ ...scope, [key]: v }),
    text = (name, label, value = "", more = {}) => (
      <label>
        {t(label)}
        <input
          name={name}
          required
          maxLength={200}
          defaultValue={value}
          {...more}
        />
      </label>
    ),
    // A version starts today or later, and never before the one it replaces.
    first = task === "edit" ? d.effectiveFrom : d.day;
  function submit(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)),
      field = (k) => String(v[k] ?? "").trim();
    send("bd/ohp/profiles", {
      ...(task === "edit" && { id: d.id, version: d.version }),
      code: old ? d.code : field("code").toUpperCase(),
      name: field("name"),
      usedFor: field("usedFor"),
      reason: field("reason"),
      sourceNote: field("sourceNote"),
      effectiveFrom: field("effectiveFrom"),
      appliesTo: {
        discipline: scope.discipline,
        bidType: scope.bidType,
        authorityKind: scope.authorityKind,
        clientKind: scope.clientKind,
        valueFromPaise: rupees(scope.from),
        valueToPaise: rupees(scope.to),
      },
      lines: ready,
      taxes: taxes
        .filter((o) => o.treatment)
        .map((o) => ({
          kind: o.kind,
          treatment: o.treatment,
          pctMilli: taxWithPercent.includes(o.kind) ? milli(o.percent) : null,
          state: o.kind === "ROYALTY" ? o.state : "",
          note: o.note.trim(),
        })),
    });
  }
  return (
    <form
      className="jmsPage jmsStack notePage ohpPage noteForm"
      onSubmit={submit}
    >
      <PageHeader
        t={t}
        title={t(
          { new: "New profile", edit: "Edit profile", version: "New version" }[
            task
          ],
        )}
        glyph={<BadgePercent />}
        parent={t("Overheads and profit")}
        back={close}
      />
      <div className="noteColumns ohpColumns ohpWide">
        <section className="noteCard">
          <DeskSection title={t("About this version")} icon={FileText}>
            <div className="ohpFields">
              {old ? (
                <p className="ohpCode">
                  <b>
                    {d.code} · {t("v")}
                    {task === "edit" ? d.revision : d.versions[0].revision + 1}
                  </b>
                </p>
              ) : (
                text("code", "Code", "", {
                  pattern: "[A-Za-z]{2,6}-[0-9]{2,4}",
                  placeholder: "OHP-04",
                  autoCapitalize: "characters",
                })
              )}
              {text("name", "Name", old?.name)}
              {text("usedFor", "Used for", old?.usedFor)}
              {text("effectiveFrom", "Starts on", first, {
                type: "date",
                min: task === "edit" ? undefined : d.day,
              })}
              {text(
                "reason",
                "Reason of this version",
                task === "edit" ? d.reason : "",
              )}
              {text(
                "sourceNote",
                "Source",
                task === "edit" ? (d.source ?? "") : "",
                { required: false },
              )}
              <Pick
                label="Discipline"
                empty="Any discipline"
                value={scope.discipline}
                set={facts("discipline")}
                list={Object.fromEntries(
                  d.disciplines.map((v) => [v.code, v.name]),
                )}
                t={t}
              />
              <Pick
                label="Bid type"
                empty="Any bid type"
                value={scope.bidType}
                set={facts("bidType")}
                list={bidTypes}
                t={t}
              />
              <Pick
                label="Kind of authority"
                empty="Any authority"
                value={scope.authorityKind}
                set={facts("authorityKind")}
                list={authorityKinds}
                t={t}
              />
              <Pick
                label="Kind of client"
                empty="Any client"
                value={scope.clientKind}
                set={facts("clientKind")}
                list={clientKinds}
                t={t}
              />
              <Figure
                label={t("Tender value from")}
                unit="₹"
                max={undefined}
                step="1"
                value={scope.from}
                set={facts("from")}
              />
              <Figure
                label={t("Tender value below")}
                unit="₹"
                max={undefined}
                step="1"
                value={scope.to}
                set={facts("to")}
              />
            </div>
          </DeskSection>
          <DeskSection title={t("Percentages")} icon={Percent}>
            <p className="noteWords muted">
              {t("Leave a percentage empty to leave its line out.")}
            </p>
            {lines.map((l, i) => (
              <Line
                key={l.kind}
                {...{ l, t }}
                change={(more) => line(i, more)}
                pct={
                  result.data?.steps.find((s) => s.kind === l.kind)?.pctMilli
                }
                hint={
                  l.kind === "HEAD_OFFICE" && d.suggestion.pctMilli != null
                    ? t("The books of {year} give {percent}", {
                        year: d.suggestion.year,
                        percent: worked(d.suggestion.pctMilli),
                      })
                    : ""
                }
              />
            ))}
          </DeskSection>
        </section>
        <section className="noteCard ohpAside">
          <DeskSection title={t("What the lines give")} icon={Calculator}>
            {result.data ? (
              <>
                <Waterfall d={result.data} t={t} />
                <p className="noteWords muted">
                  {t("About {percent} on direct cost, before taxes", {
                    percent: nearly(result.data.onDirectMilli),
                  })}
                </p>
              </>
            ) : ready.length ? (
              <Problem words={result.error} t={t} />
            ) : (
              <p className="noteEmpty">{t("Enter a percentage")}</p>
            )}
          </DeskSection>
          <DeskSection title={t("Taxes, as options")} icon={ReceiptText}>
            <p className="noteWords muted">{t("Confirm with tax adviser")}</p>
            {taxes.map((o, i) => (
              <fieldset key={o.kind} className="ohpLine">
                <legend>{t(taxKinds[o.kind])}</legend>
                <div className="ohpPair">
                  <Pick
                    label="How it counts"
                    empty="Not named"
                    value={o.treatment}
                    set={(treatment) => tax(i, { treatment })}
                    list={treatments}
                    t={t}
                  />
                  {taxWithPercent.includes(o.kind) && (
                    <Figure
                      label={t("Percentage")}
                      value={o.percent}
                      set={(percent) => tax(i, { percent })}
                      disabled={!o.treatment}
                    />
                  )}
                  {o.kind === "ROYALTY" && (
                    <Pick
                      label="State"
                      empty="Any state"
                      value={o.state}
                      set={(state) => tax(i, { state })}
                      list={Object.fromEntries(
                        d.states.map((s) => [s.code, s.name]),
                      )}
                      t={t}
                    />
                  )}
                </div>
                {o.treatment && (
                  <label>
                    {t("Note")}
                    <input
                      value={o.note}
                      maxLength={200}
                      onChange={(e) => tax(i, { note: e.target.value })}
                    />
                  </label>
                )}
              </fieldset>
            ))}
          </DeskSection>
          <div className="ohpSave">
            <Problem words={error} t={t} />
            <div className="noteActs">
              <button type="button" onClick={close}>
                {t("Cancel")}
              </button>
              <button
                className="primary"
                disabled={busy || !ready.length || !!result.error}
              >
                {t("Save draft")}
              </button>
            </div>
          </div>
        </section>
      </div>
    </form>
  );
}
function Line({ l, change, pct, hint, t }) {
  const finance = l.kind === "FINANCE",
    out = l.mode === "WORKED";
  return (
    <fieldset className="ohpLine" data-line={l.kind}>
      <legend>{t(profileKinds[l.kind])}</legend>
      {workedKinds.includes(l.kind) && (
        <Pick
          label="How it is given"
          value={l.mode}
          set={(mode) => change({ mode })}
          list={{
            PERCENT: "As a percentage",
            WORKED: finance ? "Worked from its terms" : "Worked in each tender",
          }}
          t={t}
        />
      )}
      <div className="ohpPair">
        {!out && (
          <Figure
            label={t("Percentage")}
            value={l.percent}
            set={(percent) => change({ percent })}
          />
        )}
        <Pick
          label="Works on"
          value={l.basis}
          set={(basis) => change({ basis })}
          list={bases}
          t={t}
        />
      </div>
      {hint && <small>{hint}</small>}
      {out && !finance && (
        <small>
          {t(
            "Each tender works these out from its own staff and establishment, with electricity and water.",
          )}
        </small>
      )}
      {out && finance && (
        <>
          <small>
            {t(
              "Interest only. The bank's commission and the insurance are site overheads.",
            )}
          </small>
          <div className="ohpPair">
            {Object.entries(financeTerms).map(([key, [label, unit]]) => (
              <Figure
                key={key}
                label={t(label)}
                unit={unit === "%" ? "%" : t(unit)}
                max={unit === "%" ? 100 : unit === "days" ? 730 : 240}
                step={unit === "%" ? "0.001" : "1"}
                required
                value={l.terms[key]}
                set={(v) => change({ terms: { ...l.terms, [key]: v } })}
              />
            ))}
          </div>
          {pct != null && (
            <p className="ohpGives">
              {t("Gives {percent}", { percent: worked(pct) })}
            </p>
          )}
        </>
      )}
      <label>
        {t("Reason")}
        <input
          value={l.note}
          maxLength={200}
          onChange={(e) => change({ note: e.target.value })}
        />
      </label>
    </fieldset>
  );
}
