// Guarantees and EMD (ERP-171): what we gave and what we hold, each with its word and its
// days, the limits of our banks on top, and the earnest money that is with the clients.
import { Landmark, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { forms, guaranteesPath, isDeposit, kinds, views } from "../../../../shared/finGuarantees";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Pages } from "../books/parts";
import { fullDate } from "../words";
import { GuaranteeForm, LetterForm, LimitForm } from "./forms";
import { askLabel, gText, Loaded, money, Word } from "./parts";
import { Record } from "./Record";
import "./guarantees.css";
export default function GuaranteesPage(props) {
  const { route } = props;
  return route.id ? <Record key={route.id} {...props} /> : <List {...props} />;
}
const first = (q) => (Object.hasOwn(views, q ?? "") ? q : "GIVEN");
function List({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = gText(lang),
    // A phone reads, and drafts the letter to the bank. The register is kept on a desk.
    phone = usePhone(),
    view = first(route.q),
    [version, refresh] = useState(0),
    [search, find] = useState(""),
    [page, turn] = useState(1),
    [form, show] = useState(null),
    project = scope && scope !== "all" ? scope : "",
    list = useServerData(true, "fin/guarantees", "", { view, projectId: project || "all", page, search }, "g" + version, true),
    done = (answer) => {
      show(null);
      refresh((n) => n + 1);
      if (answer?.link) go("/bill/guarantees", "All", answer.id, scope, { q: "requests" });
      else if (answer?.guaranteeId ?? answer?.open) open(answer.guaranteeId ?? answer.open);
    },
    open = (id) => go(guaranteesPath, "All", id, scope, view === "GIVEN" ? {} : { q: view });
  return (
    <div className="accPage guaPage">
      <PageHeader
        title={t("Guarantees and EMD")}
        parent={t("Accounts")}
        glyph={<ShieldCheck />}
        t={t}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
        primary={
          !phone &&
          list.data?.can.create && (
            <button type="button" className="primary" onClick={() => show({ kind: "new" })}>
              <Plus size={16} aria-hidden="true" />
              {t("Enter a guarantee")}
            </button>
          )
        }
      />
      <DeskTabs label={t("Guarantees and EMD")}>
        {Object.entries(views).map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-view={key}
            aria-pressed={view === key}
            onClick={() => {
              turn(1);
              go(guaranteesPath, "All", "", scope, key === "GIVEN" ? {} : { q: key });
            }}
          >
            {t(label)}
            {list.data && <span className="guaCount">{list.data.counts[key]}</span>}
          </button>
        ))}
      </DeskTabs>
      <Loaded of={list} t={t}>
        {(d) => (
          <>
            <Limits {...{ d, lang, phone, t }} enter={() => show({ kind: "limit" })} />
            <section className="accCard" data-guarantees={d.count}>
              <DeskSection title={t(views[view])} icon={ShieldCheck} count={d.count}>
                <div className="guaBar">
                  <input type="search" aria-label={t("Search")} placeholder={t("Number, party or bank")} value={search} onChange={(e) => (turn(1), find(e.target.value))} />
                  <span className="guaTotal">
                    <small>{t("Total")}</small>
                    <b className="postMoney">{money(d.totalPaise)}</b>
                  </span>
                </div>
                {!d.rows.length ? (
                  <p className="accNote guaEmpty">{t(view === "ACTION" ? "Nothing waits for a step" : "No guarantee here")}</p>
                ) : phone ? (
                  <Cards {...{ d, lang, open, t }} ask={(x) => show({ kind: "letter", x })} />
                ) : (
                  <Table {...{ d, lang, open, t }} ask={(x) => show({ kind: "letter", x })} />
                )}
                <Pages page={d.page} more={d.page < d.pages} turn={turn} t={t} />
              </DeskSection>
            </section>
          </>
        )}
      </Loaded>
      {form?.kind === "new" && <GuaranteeForm {...{ actor, lang, t, done }} project={project} close={() => show(null)} />}
      {form?.kind === "limit" && <LimitForm {...{ actor, t, done }} close={() => show(null)} />}
      {form?.kind === "letter" && <LetterForm {...{ t, done }} x={form.x} kind="EXTEND" close={() => show(null)} />}
    </div>
  );
}
const limitTones = { OVER: "bad", TIGHT: "warn" };
function Limits({ d, enter, lang, phone, t }) {
  const { limits } = d;
  return (
    <section className="accCard" data-limits={limits?.banks.length ?? 0}>
      <DeskSection title={t("Limits of the banks")} icon={Landmark}>
        {limits?.banks.map((b) => (
          <dl key={b.bank} className="postFigures guaLimit" data-bank={b.bank} data-word={b.word}>
            <div data-figure="limit">
              <dt>{say(lang, "{bank} non-fund limit", { bank: b.bank })}</dt>
              <dd>{money(b.limitPaise)}</dd>
            </div>
            <div data-figure="used">
              <dt>{t("Used")}</dt>
              <dd>{money(b.usedPaise)}</dd>
            </div>
            <div data-figure="free">
              <dt>{t(b.word === "OVER" ? "Beyond the limit" : "Free")}</dt>
              <dd data-tone={limitTones[b.word]}>{money(Math.abs(b.freePaise))}</dd>
              {b.word === "TIGHT" && <small>{say(lang, "A performance guarantee as large as our largest, {amount}, does not fit", { amount: money(limits.largestPaise) })}</small>}
            </div>
          </dl>
        ))}
        {limits?.others.map((o) => (
          <p key={o.bank ?? "-"} className="accNote guaNote" data-no-limit>
            {say(lang, o.bank ? "{bank}: no limit is entered, used {amount}" : "Guarantees without a bank: {amount}", { bank: o.bank, amount: money(o.usedPaise) })}
          </p>
        ))}
        {!limits && <p className="accNote guaNote">{t("The limits of the banks are for the whole company")}</p>}
        <dl className="centreFacts guaFacts">
          <div data-figure="contingent">
            <dt>{t("Contingent liability, in no journal")}</dt>
            <dd>{money(d.contingentPaise)}</dd>
          </div>
          <div data-figure="emd">
            <dt>{t("EMD paid and with the clients")}</dt>
            <dd>{money(d.emdPaise)}</dd>
          </div>
          <div data-figure="margin">
            <dt>{t("Margin money blocked")}</dt>
            <dd>{money(d.marginPaise)}</dd>
          </div>
        </dl>
        {d.can.limit && !phone && (
          <div className="guaActs">
            <button type="button" onClick={enter}>
              {t("Enter a limit")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
const days = (x, lang) => (x.daysLeft === null || x.word === "EXPIRING" ? null : x.daysLeft >= 0 ? say(lang, "Expires in {n} days", { n: x.daysLeft }) : null);
const until = (x, t) => (x.validTo ? fullDate(x.validTo) : t(isDeposit(x.form) ? forms[x.form] : "Not entered"));
const wants = (x) => x.letters.includes("EXTEND") && ["EXTENSION", "EXPIRING", "EXPIRED"].includes(x.word);
function Table({ d, lang, open, ask, t }) {
  return (
    <div className="accTable guaTable">
      <table>
        <thead>
          <tr>
            <th>{t("Kind")}</th>
            <th>{t("Party")}</th>
            <th className="num">{t("Amount")}</th>
            <th>{t("Expiry")}</th>
            <th>{t("Claims until")}</th>
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {d.rows.map((x) => (
            <tr key={x.id} data-guarantee={x.number} data-word={x.word}>
              <th scope="row">
                <button type="button" className="guaOpen" onClick={() => open(x.id)}>
                  {x.number}
                </button>
                <small>{t(kinds[x.kind])}</small>
              </th>
              <td data-name={t("Party")}>
                <span>
                  {x.party}
                  <small>{[x.about, x.bank].filter(Boolean).join(" · ")}</small>
                </span>
              </td>
              <td className="num" data-name={t("Amount")}>
                {money(x.amountPaise)}
              </td>
              <td data-name={t("Expiry")}>
                <span>
                  {until(x, t)}
                  {days(x, lang) && <small>{days(x, lang)}</small>}
                </span>
              </td>
              <td data-name={t("Claims until")} data-none={x.claimUntil ? undefined : true}>
                {x.claimUntil ? fullDate(x.claimUntil) : "—"}
              </td>
              <td data-name={t("Status")}>
                <span className="guaWord">
                  <Word x={x} lang={lang} t={t} />
                  {d.can.create && wants(x) && (
                    <button type="button" aria-label={t(askLabel(x)) + " " + x.number} onClick={() => ask(x)}>
                      {t(askLabel(x))}
                    </button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Cards({ d, lang, open, ask, t }) {
  return (
    <ul className="accRows">
      {d.rows.map((x) => (
        <li key={x.id} data-guarantee={x.number} data-word={x.word}>
          <button type="button" className="workRow accPick" onClick={() => open(x.id)}>
            <span>
              <b>{x.party}</b>
              <small>{[x.number, t(kinds[x.kind])].join(" · ")}</small>
              <small>{[until(x, t), days(x, lang)].filter(Boolean).join(" · ")}</small>
              <span className="centreLine">
                <b className="postMoney">{money(x.amountPaise)}</b>
                <Word x={x} lang={lang} t={t} />
              </span>
            </span>
          </button>
          {d.can.create && wants(x) && (
            <div className="guaActs">
              <button type="button" aria-label={t(askLabel(x)) + " " + x.number} onClick={() => ask(x)}>
                {t(askLabel(x))}
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
