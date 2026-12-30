import {
  Building2,
  ChevronDown,
  ChevronRight,
  Factory,
  Landmark,
  Network,
} from "lucide-react";
import { Fragment, useState } from "react";
import { costCentresPath } from "../../../../shared/finCentres";
import { todayIST } from "../../../../shared/today";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { finText } from "../words";
import { CentreStatement } from "./CentreStatement";
import { BudgetWord, Loaded, money, monthWord, Period } from "./parts";
import { Transfers } from "./Transfers";
// The tree of the cost centres: the company, its projects with their works and
// cost codes, the concrete plants and the departments of the head office. The
// month comes from the books, the budget from Step 12.
const tabs = [
  ["", "Cost centres"],
  ["moves", "Between projects"],
];
export default function CostCentres({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    tab = route.q === "moves" ? "moves" : "",
    [month, choose] = useState(() => todayIST().slice(0, 7)),
    open = (id) => go(costCentresPath, "All", id, scope);
  if (route.id)
    return (
      <CentreStatement
        key={route.id}
        id={route.id}
        parent="Cost centres"
        back={() => go(costCentresPath, "All", "", scope)}
        {...{ lang, t }}
      />
    );
  return (
    <div className="accPage centrePage">
      <PageHeader
        title={t("Cost centres")}
        parent={t("Accounts")}
        t={t}
        glyph={<Network />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
      />
      <div className="postBar">
        <DeskTabs label={t("Cost centres")}>
          {tabs.map(([q, label]) => (
            <button
              key={q}
              type="button"
              aria-pressed={tab === q}
              onClick={() =>
                go(costCentresPath, "All", "", scope, q ? { q } : {})
              }
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        <Period value={month} {...{ choose, lang, t }} />
      </div>
      {tab ? (
        <Transfers {...{ actor, scope, month, lang, t }} />
      ) : (
        <Tree {...{ scope, month, open, lang, t }} />
      )}
    </div>
  );
}
function Tree({ scope, month, open, lang, t }) {
  const wide = !usePhone(899),
    page = useServerData(
      true,
      "fin/cost-centres",
      "",
      { projectId: scope || "all", month },
      "",
      true,
    );
  return (
    <Loaded of={page} t={t}>
      {(d) => (
        <>
          {d.rows.map((p) => (
            <Project key={p.id} {...{ p, wide, open, month: d.month, lang, t }} />
          ))}
          {d.plants.length > 0 && (
            <section className="accCard">
              <DeskSection
                title={t("Concrete plant") + " · " + monthWord(d.month, lang)}
                icon={Factory}
                count={d.plants.length}
              >
                <ul className="accRows">
                  {d.plants.map((r) => (
                    <li key={r.id} data-centre={r.id}>
                      <Row
                        name={r.name}
                        note={t("Cost of the month")}
                        value={r.monthPaise}
                        onClick={() => open(r.id)}
                      />
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          )}
          {d.office && (
            <section className="accCard" data-centre="HO">
              <DeskSection
                title={t("Head office") + " · " + monthWord(d.month, lang)}
                icon={Landmark}
                count={d.office.length}
              >
                <Centres rows={d.office} pick={open} {...{ wide, t }} office />
                <p className="accNote">
                  {t(
                    "The budget and the cost of a department count from April to this month",
                  )}
                </p>
              </DeskSection>
            </section>
          )}
        </>
      )}
    </Loaded>
  );
}
const Row = ({ name, note, value, onClick, children = null, open = undefined }) => (
  <button
    type="button"
    className="workRow accPick"
    aria-expanded={open}
    onClick={onClick}
  >
    <span>
      <b>{name}</b>
      {note && <small>{note}</small>}
      <span className="centreLine">
        <b className="postMoney">{money(value)}</b>
        {children}
      </span>
    </span>
    {open ? (
      <ChevronDown size={16} aria-hidden="true" />
    ) : (
      <ChevronRight size={16} aria-hidden="true" />
    )}
  </button>
);
function Project({ p, wide, open, month, lang, t }) {
  return (
    <section className="accCard" data-centre={p.id}>
      <DeskSection
        title={p.name + " · " + monthWord(month, lang)}
        icon={Building2}
        count={p.works.length}
      >
        <Centres rows={p.works} sum={p} {...{ wide, t }} />
        <div className="postBar centreClear">
          <span>
            {t("Budget of the month")} <b>{money(p.monthBudgetPaise)}</b>
          </span>
          <button type="button" className="accLink" onClick={() => open(p.id)}>
            {t("Statement of the centre")}
          </button>
        </div>
      </DeskSection>
    </section>
  );
}
// The rows of one level, each with the rows below it.
function Centres({ rows, sum = null, wide, pick = null, office = false, t }) {
  const [shown, show] = useState(() => new Set()),
    keyOf = (r) => r.id ?? r.code ?? "",
    turn = (k) =>
      show((old) => {
        const next = new Set(old);
        if (!next.delete(k)) next.add(k);
        return next;
      }),
    nameOf = (r) =>
      office
        ? (r.name ?? t("Without a department"))
        : r.code
          ? [r.code, r.name && t(r.name)].filter(Boolean).join(" · ")
          : t(r.codes ? "Without a work" : "Without a cost code"),
    heads = [
      "Cost of the month",
      "Budget",
      "Used",
      "Left",
    ],
    cells = (r) =>
      [r.monthPaise, r.budgetPaise, r.usedPaise, r.variancePaise].map(
        (v, i) => (
          <td key={heads[i]} className="num postMoney" data-label={t(heads[i])}>
            {money(v)}
          </td>
        ),
      );
  if (!wide)
    return (
      <ul className="accRows">
        {rows.map((r) => {
          const k = keyOf(r),
            on = shown.has(k),
            deep = r.codes?.length > 0;
          return (
            <li key={k} data-row={r.code ?? r.name ?? ""}>
              <Row
                name={nameOf(r)}
                note={
                  t("Budget") + " " + money(r.budgetPaise) + " · " + t("Used") + " " + money(r.usedPaise)
                }
                value={r.monthPaise}
                open={deep ? on : undefined}
                onClick={() => (pick ? pick(r.id) : turn(k))}
              >
                <BudgetWord word={r.word} t={t} />
              </Row>
              {deep && on && (
                <ul className="accLevels centreCodes">
                  {r.codes.map((c) => (
                    <li key={c.code ?? ""} data-code={c.code ?? ""}>
                      <span>
                        <b>{nameOf(c)}</b>
                        <small>
                          {t("Budget") + " " + money(c.budgetPaise)} ·{" "}
                          {t("Used") + " " + money(c.usedPaise)}
                        </small>
                      </span>
                      <b className="postMoney">{money(c.monthPaise)}</b>
                      <BudgetWord word={c.word} t={t} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    );
  return (
    <div className="accTable centreTable">
      <table>
        <thead>
          <tr>
            <th>{t(office ? "Department" : "Work")}</th>
            {heads.map((h) => (
              <th key={h} className="num">
                {t(h)}
              </th>
            ))}
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = keyOf(r),
              on = shown.has(k),
              deep = r.codes?.length > 0;
            return (
              <Fragment key={k}>
                <tr data-row={r.code ?? r.name ?? ""}>
                  <th scope="row">
                    {deep || pick ? (
                      <button
                        type="button"
                        className="accLink centreOpen"
                        aria-expanded={deep ? on : undefined}
                        onClick={() => (pick ? pick(r.id) : turn(k))}
                      >
                        {deep &&
                          (on ? (
                            <ChevronDown size={14} aria-hidden="true" />
                          ) : (
                            <ChevronRight size={14} aria-hidden="true" />
                          ))}
                        {office ? nameOf(r) : (r.code ?? nameOf(r))}
                      </button>
                    ) : (
                      nameOf(r)
                    )}
                    {!office && r.code && r.name && <small>{r.name}</small>}
                  </th>
                  {cells(r)}
                  <td>
                    <BudgetWord word={r.word} t={t} />
                  </td>
                </tr>
                {on &&
                  r.codes?.map((c) => (
                    <tr
                      key={k + (c.code ?? "")}
                      data-level="2"
                      data-code={c.code ?? ""}
                    >
                      <th scope="row">{nameOf(c)}</th>
                      {cells(c)}
                      <td>
                        <BudgetWord word={c.word} t={t} />
                      </td>
                    </tr>
                  ))}
              </Fragment>
            );
          })}
          {sum && (
            <tr className="centreSum" data-sum>
              <th scope="row">{t("Total")}</th>
              {cells(sum)}
              <td>
                <BudgetWord word={sum.word} t={t} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
