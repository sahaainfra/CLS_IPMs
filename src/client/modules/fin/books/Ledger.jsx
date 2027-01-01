import { BookOpen, Scale } from "lucide-react";
import { useState } from "react";
import { ledgerPath, ledgerTabs } from "../../../../shared/finBooks";
import { cash } from "../../../../shared/rupees";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Journal } from "../Postings";
import {
  AccountTable,
  bookText,
  Days,
  Files,
  Link,
  Loaded,
  Pages,
  sided,
  State,
} from "./parts";
// The ledger of any account and the trial balance. An account of the trial
// balance opens its ledger for the same days.
export default function Ledger({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = bookText(lang),
    trial = route.q === "trial",
    [period, choose] = useState(/** @type {any} */ ({})),
    tools = { t, lang, go, hasPath, scope },
    shared = {
      tools,
      period,
      set: (more) => choose((x) => ({ ...x, ...more })),
      open: (account) => go(ledgerPath, "All", account, scope),
    };
  return (
    <div className="accPage bookPage">
      <PageHeader
        title={t(trial ? "Trial balance" : "Ledger")}
        parent={t("Accounts")}
        t={t}
        glyph={trial ? <Scale /> : <BookOpen />}
        back={() => go("/home", "All", "", scope)}
      />
      <DeskTabs label={t("Ledger and trial balance")}>
        {ledgerTabs.map(([q, label]) => (
          <button
            key={q}
            type="button"
            aria-pressed={trial === (q === "trial")}
            onClick={() => go(ledgerPath, "All", "", scope, q ? { q } : {})}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {trial ? (
        <Trial {...shared} />
      ) : (
        <Account key={route.id ?? ""} account={route.id || ""} {...shared} />
      )}
    </div>
  );
}
function Account({ account, tools, period, set, open }) {
  const { t, lang, scope } = tools,
    [page, turn] = useState(1),
    [voucher, show] = useState(null),
    query = {
      projectId: scope || "all",
      ...period,
      ...(account && { account }),
    },
    answer = useServerData(
      true,
      "fin/ledger",
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    d = answer.data,
    x = d?.ledger;
  return (
    <>
      <section className="accCard">
        <Days
          from={period.from ?? d?.from}
          to={period.to ?? d?.to}
          set={(more) => {
            turn(1);
            set({ from: d?.from, to: d?.to, ...period, ...more });
          }}
          t={t}
        >
          <label className="bookAccount">
            {t("Account")}
            <select value={account} onChange={(e) => open(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {(d?.accounts ?? []).map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code + " · " + t(a.name)}
                </option>
              ))}
            </select>
          </label>
          {x && !x.hidden && (
            <Files
              path="fin/ledger"
              name={"ledger-" + x.account + "-" + d.to}
              query={{ ...query, from: d.from, to: d.to }}
              {...{ lang, t }}
            />
          )}
        </Days>
      </section>
      <Loaded of={answer} t={t}>
        {(all) =>
          !all.ledger ? (
            <section className="accCard">
              <p className="accNote bookEmpty">
                {t("Choose an account to read its ledger")}
              </p>
            </section>
          ) : (
            <section className="accCard" data-account={all.ledger.account}>
              <DeskSection
                title={all.ledger.account + " · " + t(all.ledger.accountName)}
                icon={BookOpen}
                count={all.ledger.count}
              >
                <dl className="bookSums">
                  {[
                    ["Opening balance", sided(all.ledger.openingPaise, t)],
                    [
                      "Total debit",
                      all.ledger.debitPaise == null
                        ? t("Hidden")
                        : cash(all.ledger.debitPaise),
                    ],
                    [
                      "Total credit",
                      all.ledger.creditPaise == null
                        ? t("Hidden")
                        : cash(all.ledger.creditPaise),
                    ],
                    ["Closing balance", sided(all.ledger.closingPaise, t)],
                  ].map(([label, value]) => (
                    <div key={label} data-sum={label}>
                      <dt>{t(label)}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <AccountTable
                  x={all.ledger}
                  from={all.from}
                  to={all.to}
                  open={show}
                  tools={tools}
                />
                <Pages
                  page={all.ledger.page}
                  more={all.ledger.more}
                  {...{ turn, t }}
                />
              </DeskSection>
            </section>
          )
        }
      </Loaded>
      {voucher && (
        <Journal
          key={voucher}
          id={voucher}
          close={() => show(null)}
          read={show}
          {...{ lang, t }}
        />
      )}
    </>
  );
}
/** @type {[string,string,boolean?][]} */
const figures = [
  ["Opening balance", "openingPaise", true],
  ["Dr", "debitPaise"],
  ["Cr", "creditPaise"],
  ["Closing balance", "closingPaise", true],
];
function Trial({ tools, period, set, open }) {
  const { t, lang, scope } = tools,
    query = { projectId: scope || "all", ...period },
    answer = useServerData(true, "fin/trial-balance", "", query, "", true),
    d = answer.data;
  return (
    <>
      <section className="accCard">
        <Days
          from={period.from ?? d?.from}
          to={period.to ?? d?.to}
          set={(more) => set({ from: d?.from, to: d?.to, ...period, ...more })}
          t={t}
        >
          {d && !d.hidden && (
            <Files
              path="fin/trial-balance"
              name={"trial-balance-" + d.to}
              query={{ ...query, from: d.from, to: d.to }}
              {...{ lang, t }}
            />
          )}
        </Days>
      </section>
      <Loaded of={answer} t={t}>
        {(x) => <TrialTable {...{ x, open, t }} />}
      </Loaded>
    </>
  );
}
function TrialTable({ x, open, t }) {
  const schedules = [];
  for (const r of x.rows) {
    const key = r.schedule?.code ?? "";
    if (schedules.at(-1)?.key !== key)
      schedules.push({
        key,
        name: r.schedule?.name ?? "",
        group: r.group?.name ?? "",
        rows: [],
      });
    schedules.at(-1).rows.push(r);
  }
  return (
    <section className="accCard">
      <DeskSection
        title={t("Trial balance")}
        icon={Scale}
        count={x.rows.length}
      >
        <p className="bookTold" data-balance>
          <State tone={x.balanced ? "good" : "bad"}>
            {x.balanced
              ? t("Balanced")
              : t("Difference") +
                (x.differencePaise == null
                  ? ""
                  : " " + sided(x.differencePaise, t))}
          </State>
          {!x.balanced && !x.wholeCompany && (
            <small>
              {t(
                "The other side of some entries stands in another project or in the company",
              )}
            </small>
          )}
        </p>
        {!x.rows.length ? (
          <p className="accNote bookEmpty">{t("Nothing is posted here yet")}</p>
        ) : (
          <div className="accTable bookTable bookTrial">
            <table>
              <thead>
                <tr>
                  <th>{t("Account")}</th>
                  {figures.map(([label]) => (
                    <th key={label} className="num">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              {schedules.map((s) => (
                <tbody key={s.key} data-schedule={s.key}>
                  {s.name && (
                    <tr className="bookSchedule">
                      <th scope="rowgroup" colSpan={5}>
                        {t(s.name)} <small>{t(s.group)}</small>
                      </th>
                    </tr>
                  )}
                  {s.rows.map((r) => (
                    <tr key={r.account ?? "earlier"} data-account={r.account}>
                      <th scope="row">
                        {r.account && (
                          <Link
                            label={r.account + " " + t(r.name)}
                            onClick={() => open(r.account)}
                          >
                            {r.account}
                          </Link>
                        )}
                        <span>{t(r.name)}</span>
                      </th>
                      {figures.map(([label, k, both]) => (
                        <td
                          key={k}
                          className="num"
                          data-name={t(label)}
                          data-none={r[k] === 0 || undefined}
                        >
                          {r[k] == null
                            ? t("Hidden")
                            : !r[k]
                              ? "—"
                              : both
                                ? sided(r[k], t)
                                : cash(r[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
              {x.totals && (
                <tbody>
                  {[
                    [
                      "Total debit",
                      x.totals.openingDebitPaise,
                      x.totals.debitPaise,
                      null,
                      x.totals.closingDebitPaise,
                    ],
                    [
                      "Total credit",
                      x.totals.openingCreditPaise,
                      null,
                      x.totals.creditPaise,
                      x.totals.closingCreditPaise,
                    ],
                  ].map(([label, ...sums]) => (
                    <tr key={label} className="postTotal" data-total={label}>
                      <th scope="row">{t(label)}</th>
                      {sums.map((v, i) => (
                        <td
                          key={figures[i][0]}
                          className="num"
                          data-name={t(figures[i][0])}
                          data-none={v == null || undefined}
                        >
                          {v == null ? "" : cash(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
