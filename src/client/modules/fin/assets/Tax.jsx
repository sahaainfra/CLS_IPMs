import { Landmark, Percent, Ruler } from "lucide-react";
import { useState } from "react";
import { methods, registerReport } from "../../../../shared/finAssets";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { Files } from "../books/parts";
import { Loaded } from "../centres/parts";
import { ProposeForm } from "../ProposeForm";
import { fullDate } from "../words";
import { Confirmed, Fact, money, percent, State, years } from "./parts";
// The two books side by side: each block of the Income-tax Act for a year with its
// machines, and the lives and rates behind both, which the accountant confirms.
const shown = {
  GAIN: ["Capital gain of the block", "gainPaise"],
  EMPTY: ["Capital loss of the block", "lossPaise"],
};
export function Tax({ tools, frame }) {
  const { lang, t } = tools,
    // Nine columns of money need a wide screen. Below it each machine is a card.
    wide = !usePhone(1599),
    phone = usePhone(699),
    [year, choose] = useState(null),
    [by, show] = useState("block"),
    [version, again] = useState(0),
    [form, edit] = useState(null),
    page = useServerData(
      true,
      "fin/assets/tax",
      "",
      year ? { year } : {},
      String(version),
      true,
    ),
    d = page.data;
  return frame(
    <Loaded of={page} t={t}>
      {() => (
        <>
          <div className="postBar">
            <span className="assetBar">
              <select
                aria-label={t("Financial year")}
                value={d.year}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {d.years.map((y) => (
                  <option key={y} value={y}>
                    {y}-{String((y + 1) % 100).padStart(2, "0")}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("Register by")}
                value={by}
                onChange={(e) => show(e.target.value)}
              >
                <option value="block">{t("By tax block")}</option>
                <option value="machine">{t("By machine")}</option>
              </select>
            </span>
            <Files
              path="fin/assets/tax"
              name={registerReport + "-" + d.yearName + "-" + by}
              query={{ year: d.year, by }}
              {...{ lang, t }}
            />
          </div>
          <p className="accNote">
            {say(lang, "Worked out for the whole year, to {date}. Confirm with the tax adviser.", {
              date: fullDate(d.day),
            })}
          </p>
          {!d.blocks.length && (
            <p className="accNote">{t("No tax block has a figure in this year")}</p>
          )}
          {d.blocks.map((b) => (
            <section className="accCard" key={b.block} data-block={b.block}>
              <DeskSection title={t(b.name)} icon={Landmark} summary={percent(b.rateBp)}>
                {by === "block" ? (
                  <Block {...{ b, lang, t }} />
                ) : (
                  <Machines {...{ b, wide, lang, t }} />
                )}
              </DeskSection>
            </section>
          ))}
          <Rates {...{ d, phone, edit, lang, t }} />
          {form && (
            <Overlay
              title={t(form.row ? "Propose a change" : "New class or rate")}
              close={() => edit(null)}
              t={t}
            >
              <ProposeForm
                form={forms(d, form)[form.kind]}
                row={form.row}
                refs={{}}
                start={undefined}
                t={t}
                done={() => {
                  edit(null);
                  again((n) => n + 1);
                }}
                cancel={() => edit(null)}
              />
            </Overlay>
          )}
        </>
      )}
    </Loaded>,
  );
}
const Block = ({ b, lang, t }) => (
  <>
    <dl className="centreFacts">
      <Fact label="Opening value" t={t}>{money(b.openingPaise)}</Fact>
      <Fact label="Additions of the year" t={t}>
        {money(b.additionsPaise)}
        {b.shortPaise > 0 && (
          <small>
            {say(lang, "{amount} used for less than {days} days, at {rate}", {
              amount: money(b.shortPaise),
              days: b.shortDays,
              rate: percent((b.rateBp * b.shortBp) / 10000),
            })}
          </small>
        )}
      </Fact>
      <Fact label="Money received" t={t}>{money(b.moneyPaise)}</Fact>
      <Fact label="Depreciation" t={t}>
        {money(b.depreciationPaise)}
        {b.additionalPaise > 0 && (
          <small>
            {say(lang, "With {amount} additional", { amount: money(b.additionalPaise) })}
          </small>
        )}
      </Fact>
      <Fact label="Value at the year end" t={t}>{money(b.closingPaise)}</Fact>
      {shown[b.word] && (
        <Fact label={shown[b.word][0]} t={t}>
          <State tone="bad">{money(b[shown[b.word][1]])}</State>
        </Fact>
      )}
      <Fact label="Books less tax, machines of the register" t={t}>
        {money(b.differencePaise)}
        <small>{t("For the deferred tax")}</small>
      </Fact>
      <Fact label="Rate" t={t}>
        {percent(b.rateBp)} <Confirmed yes={b.confirmed} t={t} />
      </Fact>
    </dl>
  </>
);
const columns = [
  ["Cost", "costPaise"],
  ["Depreciation, books", "bookYearPaise"],
  ["Value in the books", "bookPaise"],
  ["Opening, tax", "openingPaise"],
  ["Additions", "additionPaise"],
  ["Money received", "moneyPaise"],
  ["Depreciation, tax", "depreciationPaise"],
  ["Closing, tax", "closingPaise"],
];
const Life = ({ r, lang, t }) =>
  [
    r.lifeMonths && years(r.lifeMonths, lang),
    r.method && t(methods[r.method]),
    say(lang, "In use from {date}", { date: fullDate(r.usedOn) }),
    r.short && t("Half the rate"),
    r.out && t("Left the company"),
  ]
    .filter(Boolean)
    .join(" · ");
const Machines = ({ b, wide, lang, t }) =>
  wide ? (
    <div className="centreTable assetTable">
      <table className="accTable" data-no-cards="">
        <thead>
          <tr>
            <th>{t("Asset")}</th>
            {columns.map(([label]) => (
              <th key={label} className="num">{t(label)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {b.rows.map((r) => (
            <tr key={r.id} data-tax={r.number}>
              <th scope="row">
                {r.name}
                <small>{[r.number, r.machine].filter(Boolean).join(" · ")}</small>
                <small><Life {...{ r, lang, t }} /></small>
              </th>
              {columns.map(([label, key]) => (
                <td key={label} className="num postMoney">{money(r[key])}</td>
              ))}
            </tr>
          ))}
          <tr data-rest="true">
            <th scope="row">{t("Rest of the block, not named by machine")}</th>
            {columns.map(([label, key]) => (
              <td key={label} className="num postMoney">
                {Object.hasOwn(b.rest, key) ? money(b.rest[key]) : "—"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  ) : (
    <div className="assetCards">
      {b.rows.map((r) => (
        <article key={r.id} data-tax={r.number}>
          <header>
            <span>
              <b>{r.name}</b>
              <small>{[r.number, r.machine].filter(Boolean).join(" · ")}</small>
              <small><Life {...{ r, lang, t }} /></small>
            </span>
          </header>
          <dl className="centreFacts">
            {columns.map(([label, key]) => (
              <Fact key={label} label={label} t={t}>{money(r[key])}</Fact>
            ))}
          </dl>
        </article>
      ))}
      <article data-rest="true">
        <header>
          <b>{t("Rest of the block, not named by machine")}</b>
        </header>
        <dl className="centreFacts">
          {columns
            .filter(([, key]) => Object.hasOwn(b.rest, key))
            .map(([label, key]) => (
              <Fact key={label} label={label} t={t}>{money(b.rest[key])}</Fact>
            ))}
        </dl>
      </article>
    </div>
  );
function Rates({ d, phone, edit, lang, t }) {
  const waits = (key) => d.waiting.find((w) => w.key === key),
    action = (kind, r) =>
      waits(r.code) ? (
        <State tone="wait">{waits(r.code).reference}</State>
      ) : (
        d.canPropose &&
        !phone && (
          <button type="button" onClick={() => edit({ kind, row: r })}>
            {t("Propose a change")}
          </button>
        )
      ),
    add = (kind, label) =>
      d.canPropose &&
      !phone && (
        <div className="centreClear">
          <span className="accNote">
            {t("The accountant confirms each value. Finance checks it and the CFO approves it.")}
          </span>
          <button type="button" onClick={() => edit({ kind, row: null })}>
            {t(label)}
          </button>
        </div>
      );
  return (
    <>
      <section className="accCard" data-classes="true">
        <DeskSection title={t("Classes and lives, Companies Act")} icon={Ruler} count={d.classes.length}>
          {add("ASSET_CLASS", "New class")}
          {!d.classes.length && (
            <p className="accNote centreEmpty">{t("No class is set yet. The accountant gives the lives.")}</p>
          )}
          <div className="assetCards">
            {d.classes.map((r) => (
              <article key={r.code} data-class={r.code}>
                <header>
                  <span>
                    <b>{t(r.name)}</b>
                    <small>{r.code}</small>
                  </span>
                  {action("ASSET_CLASS", r)}
                </header>
                <dl className="centreFacts">
                  <Fact label="Life and method" t={t}>
                    {years(r.lifeMonths, lang)} · {t(methods[r.method])}
                  </Fact>
                  <Fact label="Value at the end" t={t}>{percent(r.residualBp)}</Fact>
                  <Fact label="More for a second shift" t={t}>{percent(r.secondShiftBp)}</Fact>
                  <Fact label="From" t={t}>{fullDate(r.effectiveFrom)}</Fact>
                </dl>
                <Confirmed yes={r.confirmed} t={t} />
              </article>
            ))}
          </div>
        </DeskSection>
      </section>
      <section className="accCard" data-rates="true">
        <DeskSection title={t("Tax blocks and rates")} icon={Percent} count={d.rates.length}>
          {add("TAX_BLOCK", "New tax block")}
          {!d.rates.length && (
            <p className="accNote centreEmpty">{t("No tax block is set yet. The tax adviser gives the rates.")}</p>
          )}
          <div className="assetCards">
            {d.rates.map((r) => (
              <article key={r.code} data-rate={r.code}>
                <header>
                  <span>
                    <b>{t(r.name)}</b>
                    <small>{r.code}</small>
                  </span>
                  {action("TAX_BLOCK", r)}
                </header>
                <dl className="centreFacts">
                  <Fact label="Rate" t={t}>{percent(r.rateBp)}</Fact>
                  <Fact label="Less use in the year" t={t}>
                    {say(lang, "Below {days} days: {share} of the rate", {
                      days: r.shortDays,
                      share: percent(r.shortBp),
                    })}
                  </Fact>
                  <Fact label="Additional rate" t={t}>{percent(r.additionalBp)}</Fact>
                  <Fact label="Opening value" t={t}>
                    {r.opening
                      ? money(r.opening.amountPaise) + " · " + r.opening.year + "-" + String((r.opening.year + 1) % 100).padStart(2, "0")
                      : "—"}
                  </Fact>
                  <Fact label="From" t={t}>{fullDate(r.effectiveFrom)}</Fact>
                </dl>
                <Confirmed yes={r.confirmed} t={t} />
                {d.canPropose && !phone && !waits(r.code) && (
                  <button type="button" onClick={() => edit({ kind: "TAX_OPENING", row: r })}>
                    {t("Set the opening value")}
                  </button>
                )}
              </article>
            ))}
          </div>
        </DeskSection>
      </section>
    </>
  );
}
// ---------- the forms of a change request ----------
const share = (bp) => (bp == null ? undefined : bp * 10),
  bp = (milli) => Math.round(milli / 10),
  field = (name, label, type, more = {}) => ({ name, label, ...(type && { type }), ...more });
const forms = (d, { row }) => {
  const account = (kind) =>
      d.accounts.filter((a) => a.kind === kind).map((a) => [a.code, a.code + " · " + a.name]),
    code = row
      ? []
      : [field("code", "Code", undefined, { pattern: "[A-Z0-9][A-Z0-9\\-]{1,19}", maxLength: 20 })],
    state = field("state", "Status", "select", {
      options: () => [["ACTIVE", "Active"], ["BLOCKED", "Blocked"]],
      initial: "ACTIVE",
    }),
    confirmed = field("confirmed", "Confirmed by the accountant", "check"),
    keyOf = ({ code: made, ...values }) => [row?.code ?? made, values];
  return {
    ASSET_CLASS: {
      fields: [
        ...code,
        field("name", "Name", undefined, { maxLength: 120 }),
        field("effectiveFrom", "From", "date"),
        field("method", "Method of depreciation", "select", { options: () => Object.entries(methods) }),
        field("lifeMonths", "Life in months", "number"),
        field("residualBp", "Value at the end, % of the cost", "percent"),
        field("secondShiftBp", "More for a second shift (%)", "percent"),
        field("assetAccount", "Account of the assets", "select", { options: () => account("ASSET") }),
        field("wearAccount", "Account of the depreciation so far", "select", { options: () => account("ASSET") }),
        field("costAccount", "Account of the yearly cost", "select", { options: () => account("EXPENSE") }),
        field("taxBlock", "Tax block", "select", { optional: true, options: () => d.rates.map((r) => [r.code, r.name]) }),
        state,
        confirmed,
      ],
      values: (r) => ({ ...r, residualBp: share(r.residualBp), secondShiftBp: share(r.secondShiftBp) }),
      items(v) {
        const [key, values] = keyOf(v);
        return [{ kind: "ASSET_CLASS", key, values: { ...values, residualBp: bp(values.residualBp), secondShiftBp: bp(values.secondShiftBp) } }];
      },
    },
    TAX_BLOCK: {
      fields: [
        ...code,
        field("name", "Name", undefined, { maxLength: 120 }),
        field("effectiveFrom", "From", "date"),
        field("rateBp", "Rate (%)", "percent"),
        field("shortDays", "Full rate from days of use", "number"),
        field("shortBp", "Share of the rate below it (%)", "percent"),
        field("additionalBp", "Additional rate (%)", "percent"),
        state,
        confirmed,
      ],
      values: (r) => ({ ...r, rateBp: share(r.rateBp), shortBp: share(r.shortBp), additionalBp: share(r.additionalBp) }),
      items(v) {
        const [key, values] = keyOf(v);
        return [{ kind: "TAX_BLOCK", key, values: { ...values, rateBp: bp(values.rateBp), shortBp: bp(values.shortBp), additionalBp: bp(values.additionalBp) } }];
      },
    },
    TAX_OPENING: {
      fields: [
        field("year", "Financial year from April", "number", { initial: d.year }),
        field("amountPaise", "Opening value (₹)", "money"),
      ],
      values: (r) => r.opening ?? {},
      items: (values) => [{ kind: "TAX_OPENING", key: row.code, values }],
    },
  };
};
