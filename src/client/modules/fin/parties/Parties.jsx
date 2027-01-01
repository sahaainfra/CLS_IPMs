import {
  ChevronRight,
  ScrollText,
  Search,
  ShieldCheck,
  UsersRound,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import {
  checkStates,
  lettersPath,
  partiesPath,
  partyLedgers,
  partyTo,
  strayReasons,
} from "../../../../shared/finParties";
import { vouchersPath } from "../../../../shared/finBooks";
import { cash } from "../../../../shared/rupees";
import { msmeCategories } from "../../../../shared/partners";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { fullDate } from "../words";
import { known, sided, State, partyText } from "./parts";
import "../accountSettings.css";
import "../postings.css";
import "./parties.css";
// The party ledgers: whether every control account is equal to its parties, and
// one row for each client, supplier, subcontractor, employee, machine and bank.
const tones = { EQUAL: "good", DIFFERENCE: "bad", EMPTY: "off" };
const types = Object.entries(partyLedgers);
export default function Parties({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = partyText(lang),
    type = Object.hasOwn(partyLedgers, route.q) ? route.q : "clients",
    [text, find] = useState(""),
    [all, every] = useState(false),
    [page, turn] = useState(1),
    [opened, open] = useState(null),
    project = { projectId: scope || "all" },
    { data: check, error } = useServerData(
      true,
      "fin/subledgers/check",
      "",
      project,
    ),
    { data: list, error: failed } = useServerData(
      true,
      "fin/parties",
      "",
      {
        ...project,
        type,
        search: text,
        all: String(all),
        page: String(page),
      },
      "",
      true,
    );
  return (
    <div className="accPage partyPage">
      <PageHeader
        title={t("Party ledgers")}
        parent={t("Accounts")}
        t={t}
        glyph={<Wallet />}
        back={() => go("/home", "All", "", scope)}
        secondary={
          hasPath(lettersPath) ? (
            <button
              type="button"
              onClick={() => go(lettersPath, "All", "", scope)}
            >
              <ScrollText size={16} aria-hidden="true" />
              {t("Balance confirmations")}
            </button>
          ) : null
        }
      />
      {error && <ApiState error={error} t={t} />}
      {check && (
        <section className="accCard">
          <DeskSection
            title={t("Control accounts")}
            icon={ShieldCheck}
            count={check.ledgers.filter((l) => l.state === "DIFFERENCE").length}
          >
            <ul className="partyCheck">
              {check.ledgers.map((l) => (
                <li key={l.type} data-check={l.type}>
                  <span>
                    <b>{t(l.label)}</b>
                    <State tone={tones[l.state]}>
                      {l.state === "DIFFERENCE" && l.differencePaise !== null
                        ? say(lang, "Difference {amount}", {
                            amount: cash(l.differencePaise),
                          })
                        : t(checkStates[l.state])}
                    </State>
                  </span>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={t("Control accounts") + ": " + t(l.label)}
                    onClick={() => open(l)}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="accNote">
              {!check.on
                ? t("The daily check is switched off")
                : check.night
                  ? say(lang, "Last check of the night: {day}", {
                      day: fullDate(check.night.day),
                    })
                  : say(lang, "Balances of {day}", {
                      day: fullDate(check.day),
                    })}
            </p>
          </DeskSection>
        </section>
      )}
      <DeskTabs label={t("Party ledgers")}>
        {types.map(([key, l]) => (
          <button
            key={key}
            type="button"
            aria-pressed={type === key}
            onClick={() => {
              turn(1);
              go(partiesPath, "All", "", scope, { q: key });
            }}
          >
            {t(l.label)}
          </button>
        ))}
      </DeskTabs>
      <section className="accCard">
        <DeskSection
          title={t(partyLedgers[type].label)}
          icon={UsersRound}
          count={list?.total ?? null}
        >
          <div className="partyFind">
            <label>
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label={t("Find a party")}
                placeholder={t("Find a party")}
                value={text}
                maxLength={100}
                onChange={(e) => {
                  turn(1);
                  find(e.target.value);
                }}
              />
            </label>
            {type !== "banks" && (
              <button
                type="button"
                aria-pressed={all}
                onClick={() => {
                  turn(1);
                  every(!all);
                }}
              >
                {t("Also without a balance")}
              </button>
            )}
          </div>
          {!list ? (
            failed ? (
              <ApiState error={failed} t={t} />
            ) : (
              <p role="status">{t("Loading")}</p>
            )
          ) : list.rows.length ? (
            <List {...{ list, lang, t, go, scope }} />
          ) : (
            <p className="accNote">{t("No party here yet")}</p>
          )}
          {list && (page > 1 || list.more) && (
            <div className="accActs">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => turn(page - 1)}
              >
                {t("Previous page")}
              </button>
              <button
                type="button"
                disabled={!list.more}
                onClick={() => turn(page + 1)}
              >
                {t("Next page")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {opened && (
        <Overlay title={t(opened.label)} close={() => open(null)} t={t}>
          <Accounts
            l={opened}
            day={check.day}
            voucher={
              hasPath(vouchersPath)
                ? (v, project) =>
                    go(vouchersPath, "All", v.id, project ?? scope)
                : null
            }
            {...{ lang, t }}
          />
        </Overlay>
      )}
    </div>
  );
}
// The columns of a kind of party. What it does not have has no column.
const columns = {
  partner: [
    ["Overdue", (r) => known(r.overduePaise)],
    ["Money held", (r) => known(r.heldPaise)],
    ["Advance left", (r) => known(r.advancePaise)],
  ],
  employee: [["Advance", (r) => known(r.advancePaise)]],
  machine: [
    ["Hire earned", (r) => known(r.earnedPaise)],
    ["Cost", (r) => known(r.costPaise)],
  ],
  bank: [],
};
function List({ list, lang, t, go, scope }) {
  const partner = list.key === "partner",
    unbilled = ["suppliers", "subcontractors"].includes(list.type),
    shown = [
      ["Balance", (r) => sided(r.balancePaise, t)],
      ...(unbilled
        ? [
            [
              "Not billed yet",
              (r) =>
                r.unbilledPaise == null
                  ? t("Hidden")
                  : cash(Math.abs(r.unbilledPaise)),
            ],
          ]
        : []),
      ...columns[list.key],
    ];
  return (
    <div className="accTable partyTable">
      <table>
        <thead>
          <tr>
            <th>{t("Party")}</th>
            {shown.map(([label]) => (
              <th key={label} className="num">
                {t(label)}
              </th>
            ))}
            {partner && <th>{t("Notes")}</th>}
          </tr>
        </thead>
        <tbody>
          {list.rows.map((r) => (
            <tr key={r.id} data-party={r.code}>
              <th scope="row">
                <span>{r.name}</span>
                <button
                  type="button"
                  className="partyLink"
                  aria-label={r.name}
                  onClick={() => go(partyTo(list.type, r.id), "All", "", scope)}
                >
                  {r.code}
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </th>
              {shown.map(([label, value]) => (
                <td key={label} className="num" data-name={t(label)}>
                  {value(r)}
                </td>
              ))}
              {partner && (
                <td
                  data-name={t("Notes")}
                  data-none={
                    (!r.msme && !r.hold && !r.twice.length) || undefined
                  }
                >
                  <span className="partyWords">
                    <Words {...{ r, lang, t }} />
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** What a person must know of a party before a payment. */
export const Words = ({ r, lang, t }) => (
  <>
    {r.msme && (
      <State>{"MSME " + say(lang, msmeCategories[r.msme] ?? r.msme)}</State>
    )}
    {r.hold && (
      <State tone="bad">
        {t("No payment")}: {t(r.hold)}
      </State>
    )}
    {r.twice.map((x) => (
      <State key={x.code} tone="bad">
        {say(lang, "Possible duplicate: {name}, same {number}", {
          name: x.name,
          number: x.by,
        })}
      </State>
    ))}
  </>
);
// The control accounts of one ledger, and the lines that no party has.
function Accounts({ l, day, voucher, lang, t }) {
  const [placing, place] = useState("");
  return (
    <div className="accAbout">
      <ul className="accLevels">
        {l.accounts.map((x) => (
          <li key={x.account} data-account={x.account}>
            <span>
              <b>
                {x.account} {t(x.name)}
              </b>
              {x.state !== "EMPTY" && (
                <small>
                  {t("In the books")}: {sided(x.ledgerPaise, t)} ·{" "}
                  {t("Sum of the parties")}: {sided(x.partiesPaise, t)}
                </small>
              )}
            </span>
            <State tone={tones[x.state]}>
              {x.state === "DIFFERENCE" && x.differencePaise !== null
                ? say(lang, "Difference {amount}", {
                    amount: sided(x.differencePaise, t),
                  })
                : t(checkStates[x.state])}
            </State>
          </li>
        ))}
      </ul>
      {l.accounts.some((x) => x.stray.length) && (
        <>
          <h3>{t("Lines without their party")}</h3>
          <ul className="accLevels">
            {l.accounts.flatMap((x) =>
              x.stray.map((s) => (
                <li key={s.id} data-stray={s.journal.number}>
                  <span>
                    <b>{s.paper}</b>
                    <small>
                      {[fullDate(s.day), s.journal.number, x.account, s.project]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    <small>{s.narration}</small>
                    <small className="postWhy">
                      {t(strayReasons[s.reason])}
                      {s.party && ": " + s.party}
                    </small>
                    {voucher && s.voucher && (
                      <button
                        type="button"
                        className="partyLink"
                        onClick={() => voucher(s.voucher, s.project)}
                      >
                        {t("Voucher")} {s.voucher.number}
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    )}
                    {voucher && s.canPlace && placing !== s.id && (
                      <button
                        type="button"
                        className="partyLink"
                        onClick={() => place(s.id)}
                      >
                        {t("Give it its party")}
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    )}
                    {placing === s.id && (
                      <Place
                        line={s.id}
                        close={() => place("")}
                        done={(v) => voucher(v, s.project)}
                        {...{ day, t }}
                      />
                    )}
                  </span>
                  <span className="postMoney">{sided(s.netPaise, t)}</span>
                </li>
              )),
            )}
          </ul>
          <p>
            {t(
              "A journal voucher moves such a line to its party. Nobody guesses it.",
            )}
          </p>
        </>
      )}
    </div>
  );
}
// The voucher that gives a line its party. It is a draft: its paper and its
// approval come on the page of the voucher.
function Place({ line, day, close, done, t }) {
  const { busy, send, error: wrong } = useSend("fin/vouchers", t),
    { data: d, error } = useServerData(true, "fin/vouchers/parties/" + line);
  if (!d)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <small role="status">{t("Loading")}</small>
    );
  return (
    <form
      className="accForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        send(
          "",
          "POST",
          {
            placesLine: line,
            party: f.get("party"),
            narration: f.get("narration"),
            day,
          },
          done,
        );
      }}
    >
      <label>
        {t("Party")}
        <select name="party" defaultValue="" required>
          <option value="" disabled>
            {t("Choose")}
          </option>
          {d.parties.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name} · {p.code}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Narration")}
        <textarea
          name="narration"
          rows={2}
          required
          minLength={20}
          maxLength={500}
        />
      </label>
      {wrong}
      <div className="accActs">
        <button type="button" onClick={close}>
          {t("Close")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
      </div>
    </form>
  );
}
