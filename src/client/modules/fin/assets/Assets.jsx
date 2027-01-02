import {
  Building2,
  CalendarCheck,
  ChevronRight,
  Landmark,
  List,
  Plus,
  Scale,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { assetsPath, assetTabs } from "../../../../shared/finAssets";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Figures, Loaded } from "../centres/parts";
import { fullDate } from "../words";
import { AssetForm } from "./AssetForms";
import { AssetPage } from "./AssetPage";
import { Month } from "./Month";
import { AssetState, assetText, money, PapersWord, State } from "./parts";
import { Return } from "./Return";
import { Tax } from "./Tax";
// Fixed assets: the register with the machine, its papers and its two values, the
// depreciation of a month, what each machine earns, and the tax blocks.
const icons = { "": List, month: CalendarCheck, return: Truck, tax: Landmark };
export default function Assets(props) {
  const { actor, go, route, scope, hasPath } = props,
    lang = actor.language,
    t = assetText(lang),
    tab = assetTabs.some(([q]) => q === route.q) ? route.q : "",
    tools = { actor, go, route, scope, hasPath, lang, t },
    frame = (children, header = {}) => (
      <div className="accPage centrePage assetPage" data-tab={tab || "register"}>
        <PageHeader
          title={t("Fixed assets")}
          parent={t("Accounts")}
          t={t}
          glyph={<Building2 />}
          back={() =>
            route.id
              ? go(assetsPath, "All", "", scope, tab ? { q: tab } : {})
              : go(hasPath("/home") ? "/home" : "/", "All", "", scope)
          }
          {...header}
        />
        {!route.id && (
          <DeskTabs label={t("Fixed assets")}>
            {assetTabs.map(([q, label]) => {
              const Icon = icons[q];
              return (
                <button
                  key={q}
                  type="button"
                  aria-pressed={tab === q}
                  onClick={() => go(assetsPath, "All", "", scope, q ? { q } : {})}
                >
                  <Icon size={16} aria-hidden="true" />
                  {t(label)}
                </button>
              );
            })}
          </DeskTabs>
        )}
        {children}
      </div>
    );
  if (route.id)
    return <AssetPage key={route.id} {...{ tools, frame }} id={route.id} />;
  const Body = { "": Register, month: Month, return: Return, tax: Tax }[tab];
  return <Body key={tab + scope} {...{ tools, frame }} />;
}
function Register({ tools, frame }) {
  const { go, scope, lang, t } = tools,
    wide = !usePhone(1023),
    phone = usePhone(699),
    [version, again] = useState(0),
    [adding, add] = useState(false),
    page = useServerData(
      true,
      "fin/assets",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    d = page.data,
    open = (r) => go(assetsPath, "All", r.id, scope);
  return frame(
    <Loaded of={page} t={t}>
      {() => (
        <>
          <Summary {...{ d, lang, t }} />
          {d.openRates && (
            <p className="accNote" data-open-rates="true">
              {t("Some lives and rates are demo values until the accountant confirms them.")}
            </p>
          )}
          <section className="accCard">
            <DeskSection title={t("Register")} icon={List} count={d.rows.length}>
              {!d.rows.length ? (
                <p className="accNote centreEmpty">
                  {t("No fixed asset is entered yet")}
                </p>
              ) : wide ? (
                <Table {...{ d, open, lang, t }} />
              ) : (
                <ul className="accRows">
                  {d.rows.map((r) => (
                    <li key={r.id} data-asset={r.number}>
                      <button
                        type="button"
                        className="workRow accPick"
                        onClick={() => open(r)}
                      >
                        <span>
                          <b>{r.name}</b>
                          <small>
                            {[r.number, r.machine?.code, r.project]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          <span className="assetPair">
                            <small>{t("Cost")}</small>
                            <span className="postMoney">{money(r.costPaise)}</span>
                          </span>
                          <span className="assetPair">
                            <small>{t("Value in the books")}</small>
                            <span className="postMoney">{money(r.bookPaise)}</span>
                          </span>
                          <span className="centreLine">
                            <Word {...{ r, lang, t }} />
                          </span>
                        </span>
                        <ChevronRight size={17} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </DeskSection>
          </section>
          {d.books.length > 0 && <Books {...{ d, t }} />}
          {adding && (
            <AssetForm
              {...{ lang, t, scope }}
              close={() => add(false)}
              done={(made) => {
                add(false);
                again((n) => n + 1);
                open(made);
              }}
            />
          )}
        </>
      )}
    </Loaded>,
    {
      // A phone reads and checks the tag. An asset is entered on a wider screen.
      primary: d?.can.create && !phone && (
        <button type="button" className="primary" onClick={() => add(true)}>
          <Plus size={16} aria-hidden="true" />
          {t("New asset")}
        </button>
      ),
    },
  );
}
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const Summary = ({ d, t }) => (
  <Figures
    t={t}
    rows={[
      ["Cost", money(d.totals.costPaise)],
      ["Value in the books", money(d.totals.bookPaise)],
      ...(d.blocks.length
        ? [
            ["Tax blocks, opening", money(sum(d.blocks, "openingPaise"))],
            ["Additions of the year", money(sum(d.blocks, "additionsPaise"))],
            ["Money received", money(sum(d.blocks, "moneyPaise"))],
          ]
        : []),
    ]}
  />
);
/** One word for a row: what waits, what is not in use, or the papers. */
const Word = ({ r, lang, t }) =>
  r.waiting || r.state !== "ACTIVE" ? (
    <AssetState of={r.waiting ? "WAITING" : r.state} t={t} />
  ) : r.papers ? (
    <PapersWord of={r.papers} {...{ lang, t }} />
  ) : (
    <AssetState of={r.state} t={t} />
  );
const Table = ({ d, open, lang, t }) => (
  <div className="centreTable assetTable">
    <table className="accTable" data-no-cards="">
      <thead>
        <tr>
          <th>{t("Asset")}</th>
          <th>{t("Class")}</th>
          <th>{t("Project")}</th>
          <th className="num">{t("Cost")}</th>
          <th className="num">{t("Value in the books")}</th>
          {d.both && <th className="num">{t("Value for tax")}</th>}
          <th>{t("Papers and status")}</th>
        </tr>
      </thead>
      <tbody>
        {d.rows.map((r) => (
          <tr key={r.id} data-asset={r.number}>
            <th scope="row">
              <button type="button" className="accLink" onClick={() => open(r)}>
                {r.name}
              </button>
              <small>{[r.number, r.machine?.code].filter(Boolean).join(" · ")}</small>
            </th>
            <td>{t(r.className)}</td>
            <td>
              {r.project}
              {r.closedOn && (
                <small>{say(lang, "Left on {date}", { date: fullDate(r.closedOn) })}</small>
              )}
            </td>
            <td className="num postMoney">{money(r.costPaise)}</td>
            <td className="num postMoney">{money(r.bookPaise)}</td>
            {d.both && <td className="num postMoney">{money(r.taxPaise)}</td>}
            <td>
              <Word {...{ r, lang, t }} />
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="centreSum">
          <th scope="row" colSpan={3}>
            {t("In use")}
          </th>
          <td className="num postMoney">{money(d.totals.costPaise)}</td>
          <td className="num postMoney">{money(d.totals.bookPaise)}</td>
          {d.both && <td />}
          <td />
        </tr>
      </tfoot>
    </table>
  </div>
);
const Books = ({ d, t }) => (
  <section className="accCard" data-books="true">
    <DeskSection title={t("Register and books")} icon={Scale}>
      <dl className="centreFacts">
        {d.books.map((b) => (
          <div key={b.account} data-account={b.account}>
            <dt>
              {b.account} · {t(b.name)}
            </dt>
            <dd className="assetWords">
              <span className="postMoney">{money(b.booksPaise)}</span>
              <State tone={b.equal ? "good" : "bad"}>
                {b.equal
                  ? t("Equal")
                  : t("The register has") + " " + money(b.registerPaise)}
              </State>
            </dd>
          </div>
        ))}
      </dl>
    </DeskSection>
  </section>
);
