import {
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ReceiptText,
} from "lucide-react";
import { useState } from "react";
import {
  accrualKinds,
  bcaPath,
  bcaReport,
  bcaTabs,
} from "../../../../shared/budgetActual";
import { todayIST } from "../../../../shared/today";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Files } from "../books/parts";
import { fullDate } from "../words";
import { Accruals } from "./Accruals";
import { Alerts } from "./Alerts";
import {
  budgetText,
  Figures,
  Loaded,
  money,
  nameOf,
  PapersSheet,
  quantity,
  RowSheet,
  Word,
} from "./parts";
// Budget against committed against actual of one project, the accruals of the
// month that make the actual complete, and the alerts of its budget lines.
export default function BudgetActual(props) {
  const { actor, go, route, scope, hasPath } = props,
    lang = actor.language,
    t = budgetText(lang),
    phone = usePhone(),
    tab = bcaTabs.some(([q]) => q === route.q) ? route.q : "",
    // Under Both projects this page shows one of them.
    [chosen, choose] = useState(route.project ?? ""),
    project = scope && scope !== "all" ? scope : chosen,
    tools = { actor, go, route, scope, hasPath, lang, t },
    frame = (data, children, { primary = null, secondary = null, phoneAction = false } = {}) => (
      <div className="accPage bcaPage">
        <PageHeader
          title={t("Budget and actual")}
          parent={t("Accounts")}
          t={t}
          glyph={<CircleDollarSign />}
          back={() =>
            route.id
              ? go(bcaPath, "All", "", scope, { q: tab })
              : go(hasPath("/home") ? "/home" : "/", "All", "", scope)
          }
          project={
            data?.projects.length > 1 &&
            (!scope || scope === "all") && (
              <select
                className="singleProject"
                aria-label={t("Project")}
                value={data.project}
                onChange={(e) => choose(e.target.value)}
              >
                {data.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )
          }
          secondary={phoneAction && phone ? null : secondary}
          {...{ primary, phoneAction }}
        />
        <DeskTabs label={t("Budget and actual")}>
          {bcaTabs.map(([q, label]) => (
            <button
              key={q}
              type="button"
              aria-pressed={tab === q}
              onClick={() => go(bcaPath, "All", "", scope, q ? { q } : {})}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        {children}
      </div>
    ),
    Body = { "": Table, accruals: Accruals, alerts: Alerts }[tab];
  return <Body key={tab + project} {...{ tools, project, frame }} />;
}
function Table({ tools, project, frame }) {
  const { lang, t } = tools,
    wide = !usePhone(1023),
    [asOf, pick] = useState(todayIST),
    [sheet, open] = useState(null),
    [opened, toggle] = useState(() => new Set()),
    page = useServerData(true, "fin/bca", "", { project: project || "all", asOf }, "", true),
    d = page.data;
  const flip = (key) =>
    toggle((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return frame(
    d,
    <>
      <div className="bcaBar">
        <label>
          {t("As on")}
          <input
            type="date"
            required
            max={todayIST()}
            value={asOf}
            onChange={(e) => e.target.value && pick(e.target.value)}
          />
        </label>
        {d && (
          <Files
            path="fin/bca"
            name={bcaReport + "-" + d.project + "-" + d.asOf}
            query={{ project: d.project, asOf: d.asOf }}
            {...{ lang, t }}
          />
        )}
      </div>
      <Loaded of={page} t={t}>
        {() => (
          <>
            <Figures
              t={t}
              rows={[
                ["Budget", money(d.total.budgetPaise)],
                ["Committed open", money(d.total.committedPaise)],
                ["Actual", money(d.total.actualPaise)],
                ["Balance", money(d.total.balancePaise), d.total.balancePaise < 0 ? "bad" : null],
              ]}
            />
            <p className="accNote bcaNote">
              {d.budget
                ? say(lang, "Budget in force: {name}", {
                    name: d.budget.reference + " Rev " + d.budget.revision,
                  })
                : t("No approved budget for this project")}
              {d.waiting &&
                " · " +
                  say(lang, "Rev {n} waits for approval", {
                    n: d.waiting.revision,
                  })}
              {" · "}
              {t(
                d.earnedKnown
                  ? "Variance is the value of the work done less its actual cost"
                  : "The value of the work done is known for today only",
              )}
            </p>
            {wide ? (
              <Wide {...{ d, tools, open, opened, flip }} />
            ) : (
              d.groups.map((g) => (
                <section key={g.key} className="accCard" data-group={g.name}>
                  <DeskSection
                    title={t(g.name)}
                    icon={Boxes}
                    summary={money(g.total.actualPaise + g.total.committedPaise)}
                  >
                    <Cards {...{ g, d, tools, open }} />
                  </DeskSection>
                </section>
              ))
            )}
            <AccrualCard {...{ d, lang, t }} />
          </>
        )}
      </Loaded>
      {sheet?.figure ? (
        <PapersSheet {...sheet} close={() => open(null)} tools={tools} />
      ) : (
        sheet && <RowSheet {...sheet} close={() => open(null)} tools={tools} />
      )}
    </>,
  );
}
const figures = [
  ["budget", "Budget", "budgetPaise"],
  ["committed", "Committed open", "committedPaise"],
  ["actual", "Actual", "actualPaise"],
];
const asked = (d, r, more = {}) => ({
  project: d.project,
  asOf: d.asOf,
  group: r.group,
  ...more,
});
// ---------- the table of a computer ----------
function Wide({ d, tools, open, opened, flip }) {
  const { t } = tools;
  return (
    <section className="accCard accTable bcaTable">
      <table>
        <thead>
          <tr>
            <th>{t("Cost head")}</th>
            {figures.map(([k, label]) => (
              <th key={k} className="num">
                {t(label)}
              </th>
            ))}
            <th className="num">{t("Balance")}</th>
            <th className="num">{t("Variance")}</th>
            <th>{t("Status")}</th>
          </tr>
        </thead>
        {d.groups.map((g) => {
          // Contingency and reserve are one line each and no group.
          const single = ["CONTINGENCY", "RESERVE"].includes(g.key);
          return (
            <tbody key={g.key} data-group={g.name}>
              {!single && g.key !== "HEAD_OFFICE" && (
                <tr className="bcaGroup">
                  <th scope="rowgroup" colSpan={7}>
                    {t(g.name)}
                  </th>
                </tr>
              )}
              {g.rows.map((r) => (
                <Branch
                  key={r.key}
                  level={0}
                  query={asked(d, r, { head: r.key })}
                  {...{ r, tools, open, opened, flip }}
                />
              ))}
              {g.rows.length > 1 && (
                <tr className="bcaSum" data-total={g.name}>
                  <th scope="row">{say(tools.lang, "Total: {name}", { name: t(g.name) })}</th>
                  <Cells r={g.total} t={t} />
                </tr>
              )}
            </tbody>
          );
        })}
        <tbody>
          <tr className="bcaSum" data-total="all">
            <th scope="row">{t("Total")}</th>
            <Cells r={d.total} t={t} />
          </tr>
        </tbody>
      </table>
    </section>
  );
}
function Cells({ r, t, open = null }) {
  return (
    <>
      {figures.map(([figure, label, k]) => (
        <td key={figure} className="num">
          {open && r[k] !== 0 ? (
            <button
              type="button"
              className="bcaFigure"
              aria-label={t(label) + ": " + money(r[k])}
              onClick={() => open(figure, label)}
            >
              {money(r[k])}
            </button>
          ) : (
            <span className="postMoney">{money(r[k])}</span>
          )}
        </td>
      ))}
      <td className="num">
        <span className="postMoney" data-below={r.balancePaise < 0 || undefined}>
          {money(r.balancePaise)}
        </span>
      </td>
      <td className="num">
        <span className="postMoney" data-below={r.variancePaise < 0 || undefined}>
          {money(r.variancePaise)}
        </span>
      </td>
      <td>
        <Word r={r} t={t} />
      </td>
    </>
  );
}
const deeper = ["costcode", "wbs"];
const unused = (r) => !r.budgetPaise && !r.committedPaise && !r.actualPaise;
// A head opens to its cost codes, and a cost code to its works.
function Branch({ r, level, query, tools, open, opened, flip }) {
  const { t } = tools,
    key = JSON.stringify(query),
    empty = unused(r),
    shown = opened.has(key),
    title = nameOf(r, t);
  return (
    <>
      <tr data-row={r.name} data-level={level} data-open={shown || undefined}>
        <th scope="row">
          {level < deeper.length && !empty ? (
            <button
              type="button"
              className="bcaToggle"
              aria-expanded={shown}
              onClick={() => flip(key)}
            >
              {shown ? (
                <ChevronDown size={16} aria-hidden="true" />
              ) : (
                <ChevronRight size={16} aria-hidden="true" />
              )}
              <span>{title}</span>
            </button>
          ) : (
            <span className="bcaLeaf">{title}</span>
          )}
        </th>
        <Cells
          {...{ r, t }}
          open={(figure, label) =>
            open({ figure, query, title: title + " · " + t(label) })
          }
        />
      </tr>
      {shown && <Children {...{ level, query, tools, open, opened, flip }} />}
    </>
  );
}
/** @param {any} props */
function Children({ level, query, tools, ...rest }) {
  const { t } = tools,
    page = useServerData(true, "fin/bca", "", { ...query, level: deeper[level] }, "", true),
    rows = page.data?.groups.flatMap((g) => g.rows);
  if (!rows)
    return (
      <tr>
        <td colSpan={7}>
          <Loaded of={page} t={t}>
            {() => null}
          </Loaded>
        </td>
      </tr>
    );
  return rows.map((r) => (
    <Branch
      key={r.key}
      level={level + 1}
      query={{
        ...query,
        ...(level === 0
          ? { costCode: r.code ?? "" }
          : { wbs: r.wbs ?? "", item: r.item ?? "" }),
      }}
      {...{ r, tools, ...rest }}
    />
  ));
}
// ---------- the cards of a phone ----------
function Cards({ g, d, tools, open }) {
  const { t } = tools;
  return (
    <ul className="accRows">
      {g.rows.map((r) => (
        <li key={r.key} data-row={r.name}>
          <button
            type="button"
            className="workRow accPick"
            onClick={() =>
              open({ title: nameOf(r, t), query: asked(d, r, { head: r.key }) })
            }
          >
            <span>
              <span className="bcaLine">
                <b>{nameOf(r, t)}</b>
                <Word r={r} t={t} />
              </span>
              {unused(r) ? (
                <small>{t("No budget and no cost")}</small>
              ) : (
                <>
                  <small>
                    {t("Budget")} {money(r.budgetPaise)}
                  </small>
                  <small>
                    {t("Committed and actual")}{" "}
                    {money(r.committedPaise + r.actualPaise)}
                  </small>
                  <small>
                    {t("Balance")} {money(r.balancePaise)}
                  </small>
                </>
              )}
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
// ---------- what the actual has without a bill ----------
function AccrualCard({ d, lang, t }) {
  return (
    <section className="accCard" data-group="Accruals in actual">
      <DeskSection
        title={t("Accruals in actual")}
        icon={ReceiptText}
        count={d.accruals.length}
      >
        {d.accruals.length ? (
          <ul className="accLevels">
            {d.accruals.map((x, i) => (
              <li key={i} data-accrual={x.sourceNo}>
                <span>
                  <b>{[x.number, x.party, x.title && t(x.title)].filter(Boolean).join(" · ")}</b>
                  <small>
                    {[t(accrualKinds[x.kind]), x.sourceNo, x.sourceOn && fullDate(x.sourceOn)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {x.quantityMilli != null && x.ratePaise != null && (
                    <small>
                      {quantity(x.quantityMilli)} {x.unit} × {money(x.ratePaise)}
                    </small>
                  )}
                </span>
                <span className="postMoney">{money(x.amountPaise)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">
            {say(lang, "Everything in the actual cost has its bill")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
