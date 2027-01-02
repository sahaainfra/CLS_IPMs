import { CalendarCheck, CheckCheck } from "lucide-react";
import { useState } from "react";
import { assetsPath } from "../../../../shared/finAssets";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { Figures, Loaded, monthWord } from "../centres/parts";
import { fullDate } from "../words";
import { money, State } from "./parts";
// The depreciation of a month: worked out by day from the lives of the classes,
// and in the books when the Accounts Manager or the CFO confirms the sum.
const before = (month, n) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 - n, 1))
    .toISOString()
    .slice(0, 7);
export function Month({ tools, frame }) {
  const { go, route, scope, lang, t } = tools,
    wide = !usePhone(899),
    phone = usePhone(699),
    chosen = route.listParams?.period ?? null,
    [version, again] = useState(0),
    [asking, ask] = useState(false),
    page = useServerData(
      true,
      "fin/assets/depreciation",
      "",
      { projectId: scope || "all", ...(chosen && { month: chosen }) },
      String(version),
      true,
    ),
    d = page.data;
  return frame(
    <Loaded of={page} t={t}>
      {() => (
        <>
          <div className="postBar">
            <select
              aria-label={t("Month")}
              value={d.month}
              onChange={(e) =>
                go(assetsPath, "All", "", scope, { q: "month", period: e.target.value })
              }
            >
              {Array.from({ length: 12 }, (_, i) => before(d.newest, i)).map((m) => (
                <option key={m} value={m}>
                  {monthWord(m, lang)}
                </option>
              ))}
            </select>
            <State tone={d.run ? "good" : "wait"}>
              {d.run
                ? say(lang, "Confirmed by {name}, {date}", {
                    name: d.run.by,
                    date: fullDate(d.run.on),
                  })
                : t(d.rows.length ? "To confirm" : "Nothing to confirm")}
            </State>
          </div>
          <Figures
            t={t}
            rows={[
              ["Depreciation", money(d.totalPaise)],
              ...d.projects
                .filter((p) => p.paise)
                .map((p) => [p.code, money(p.paise)]),
            ]}
          />
          {d.confirmsInAll && (
            <div className="accCard centreClear" data-confirm-in="all">
              <span className="accNote">
                {t("The depreciation is confirmed for all projects together")}
              </span>
              <button
                type="button"
                onClick={() => go(assetsPath, "All", "", "all", { q: "month", period: d.month })}
              >
                {t("All projects")}
              </button>
            </div>
          )}
          {d.openRates && (
            <p className="accNote" data-open-rates="true">
              {t("Some lives and rates are demo values until the accountant confirms them.")}
            </p>
          )}
          <section className="accCard">
            <DeskSection title={t("By asset")} icon={CalendarCheck} count={d.rows.length}>
              {!d.rows.length ? (
                <p className="accNote centreEmpty">
                  {t("No asset has a depreciation in this month")}
                </p>
              ) : wide ? (
                <div className="centreTable">
                  <table className="accTable" data-no-cards="">
                    <thead>
                      <tr>
                        <th>{t("Asset")}</th>
                        <th>{t("Project")}</th>
                        <th>{t("Days")}</th>
                        <th className="num">{t("Depreciation")}</th>
                        <th>{t("In the books")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.rows.map((r) => (
                        <tr key={r.assetId + r.from} data-wear={r.reference}>
                          <th scope="row">
                            {r.name}
                            <small>{r.reference}</small>
                          </th>
                          <td>{r.project}</td>
                          <td>
                            <Days {...{ r, lang }} />
                          </td>
                          <td className="num postMoney">{money(r.paise)}</td>
                          <td>{r.journal ?? t("Not posted yet")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="accRows">
                  {d.rows.map((r) => (
                    <li key={r.assetId + r.from} data-wear={r.reference}>
                      <div className="assetRow">
                        <span>
                          <b>{r.name}</b>
                          <small>{[r.reference, r.project].join(" · ")}</small>
                          <small>
                            <Days {...{ r, lang }} />
                          </small>
                          <small>{r.journal ?? t("Not posted yet")}</small>
                        </span>
                        <span className="postMoney">{money(r.paise)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </DeskSection>
          </section>
          {asking && (
            <Confirm
              {...{ d, lang, t }}
              close={() => ask(false)}
              done={() => {
                ask(false);
                again((n) => n + 1);
              }}
            />
          )}
        </>
      )}
    </Loaded>,
    {
      primary: d?.canConfirm && (
        <button type="button" className="primary" onClick={() => ask(true)}>
          <CheckCheck size={16} aria-hidden="true" />
          {t(phone ? "Confirm" : "Confirm the depreciation")}
        </button>
      ),
    },
  );
}
const Days = ({ r, lang }) =>
  [
    say(lang, "{n} days, {from} to {to}", {
      n: r.days,
      from: fullDate(r.from),
      to: fullDate(r.through),
    }),
    r.shifts > 0 &&
      say(lang, "{n} days with two shifts, {amount} more", {
        n: r.shifts,
        amount: money(r.extraPaise),
      }),
  ]
    .filter(Boolean)
    .join(" · ");
function Confirm({ d, close, done, lang, t }) {
  const { busy, send, error } = useSend("fin/assets/depreciation", t),
    [seen, see] = useState(false);
  return (
    <Overlay title={t("Confirm the depreciation")} close={close} t={t}>
      <form
        className="accForm accAbout"
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "",
            "POST",
            {
              month: d.month,
              totalPaise: d.totalPaise,
              ...(d.openRates && { openRates: seen }),
            },
            done,
          );
        }}
      >
        <p>
          {say(lang, "{amount} for {month} goes into the books, by project and machine.", {
            amount: money(d.totalPaise),
            month: monthWord(d.month, lang),
          })}
        </p>
        {d.openRates && (
          <label className="finCheck">
            <input
              type="checkbox"
              required
              checked={seen}
              onChange={(e) => see(e.target.checked)}
            />
            {t("I saw that the accountant has not confirmed every rate")}
          </label>
        )}
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t("Confirm")}
        </button>
      </form>
    </Overlay>
  );
}
