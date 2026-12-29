import { useState } from "react";
import {
  ArrowUpRight,
  BookCheck,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  IdCard,
  ListChecks,
  NotebookPen,
  Users,
  Wallet,
} from "lucide-react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { compliancePath, labourPath } from "../../../shared/labour";
import { debitPath } from "../../../shared/debitNotes";
import { registerPath } from "../../../shared/registration";
import { useServerData } from "../../platform/shell/useNavigation";
import {
  DeskSection,
  DeskTabs,
  RecordLink,
} from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Overlay } from "../../platform/shell/ShellParts";
import { Compliance, PaymentCheck } from "./Compliance";
import { DiaryForm, ManpowerForm } from "./LabourForms";
import { percent, Row, Step, Word } from "./labourParts";
import "./measurements.css";
import "./debitNotes.css";
import "./subLabour.css";
const licenceTitle = "Labour licence";
const tabs = ["Labour", "Compliance", "Payment check"];
// One bar for each day that was written down, and the promised level over it.
// The bars are thin, so the chart is one control: a tap takes the day under the
// finger, the arrow keys go from day to day.
function Days({ rows, selected, select, t, dates }) {
  const top = Math.max(1, ...rows.flatMap((r) => [r.committed, r.actual ?? 0])),
    at = Math.max(
      0,
      rows.findIndex((r) => r.day === selected),
    ),
    pick = (i) => select(rows[Math.min(rows.length - 1, Math.max(0, i))].day);
  const words = (r) =>
    [
      dates(r.day),
      r.actual == null
        ? t(r.word)
        : t("{n} of {m} workers", { n: r.actual, m: r.committed }),
      r.short && t("Shortfall") + " " + percent(r.shortfallBp),
    ]
      .filter(Boolean)
      .join(" · ");
  const keys = {
    ArrowLeft: at - 1,
    ArrowDown: at - 1,
    ArrowRight: at + 1,
    ArrowUp: at + 1,
    Home: 0,
    End: rows.length - 1,
  };
  return (
    <div
      className="labourDays"
      role="slider"
      tabIndex={0}
      aria-label={t("Workers a day")}
      aria-valuemin={1}
      aria-valuemax={rows.length}
      aria-valuenow={at + 1}
      aria-valuetext={words(rows[at])}
      style={/** @type {any} */ ({ "--days": rows.length })}
      onKeyDown={(e) => {
        if (!Object.hasOwn(keys, e.key)) return;
        e.preventDefault();
        pick(keys[e.key]);
      }}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        pick(
          Math.floor(((e.clientX - box.left) / box.width) * rows.length),
        );
      }}
    >
      {rows.map((r) => (
        <span
          key={r.day}
          data-day={r.day}
          data-now={r.day === selected || undefined}
          data-short={r.short || undefined}
          title={words(r)}
        >
          <span className="labourPlot">
            {r.committed > 0 && (
              <b
                className="labourLevel"
                style={{ bottom: (r.committed / top) * 100 + "%" }}
              />
            )}
            {r.actual != null && (
              <b
                className="labourBar"
                style={{ height: (r.actual / top) * 100 + "%" }}
              />
            )}
          </span>
          <small>{Number(r.day.slice(8))}</small>
        </span>
      ))}
    </div>
  );
}
function Trades({ row, t }) {
  return (
    <table className="noteLog">
      <thead>
        <tr>
          <th>{t("Trade")}</th>
          <th className="num">{t("Committed")}</th>
          <th className="num">{t("On site")}</th>
          <th className="num">{t("Shortfall")} %</th>
        </tr>
      </thead>
      <tbody>
        {row.trades.map((x) => (
          <tr key={x.trade}>
            <td>{x.trade}</td>
            <td className="num">{x.committed}</td>
            <td className="num">{x.actual ?? "—"}</td>
            <td className="num">
              {x.shortfallBp == null ? "—" : percent(x.shortfallBp, "")}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th>{t("Total")}</th>
          <td className="num">{row.committed}</td>
          <td className="num">{row.actual ?? "—"}</td>
          <td className="num">
            {row.shortfallBp == null ? "—" : percent(row.shortfallBp, "")}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
// Every subcontractor of the project on its last day.
function Firms({ d, chosen, open, t, dates }) {
  return (
    <section className="noteCard">
      <table className="noteTable labourFirms">
        <thead>
          <tr>
            <th>{t("Subcontractor")}</th>
            <th>{t("Last day")}</th>
            <th className="num">{t("Committed")}</th>
            <th className="num">{t("On site")}</th>
            <th className="num">{t("Average")}</th>
            <th>{t("State")}</th>
          </tr>
        </thead>
        <tbody>
          {d.firms.map((f) => (
            <tr
              key={f.id}
              aria-current={f.id === chosen || undefined}
              onClick={() => open(f.id)}
            >
              <td>
                <button
                  type="button"
                  className="noteOpen"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(f.id);
                  }}
                >
                  {f.name}
                </button>
              </td>
              <td>{f.latest ? dates(f.latest.day) : "—"}</td>
              <td className="num">
                <span className="phoneLabel">{t("Committed")} </span>
                {f.latest?.committed ?? "—"}
              </td>
              <td className="num">
                <span className="phoneLabel">{t("On site")} </span>
                {f.latest?.actual ?? "—"}
              </td>
              <td className="num">{f.average ?? "—"}</td>
              <td>
                <Word
                  t={t}
                  bad={f.latest?.short}
                  text={
                    !f.latest
                      ? "Not reported"
                      : f.latest.short
                        ? "Shortfall"
                        : "Reported"
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
function Licence({ f, t, dates, close }) {
  const { allowed, over } = f.licence;
  return (
    <Overlay title={licenceTitle} close={close} t={t}>
      <div className="jmsStack noteForm">
        <Row label={f.name}>{f.reference}</Row>
        <Row label={t("Licence allows")}>
          {allowed == null
            ? t("Not in the registration")
            : t("{n} workers", { n: allowed })}
        </Row>
        <Row label={t("On site")}>
          {f.latest?.actual == null
            ? "—"
            : t("{n} workers", { n: f.latest.actual })}
        </Row>
        {over.length ? (
          <ul className="labourOver">
            {over.map((x) => (
              <li key={x.day}>
                <Word
                  t={t}
                  bad
                  text="{n} workers on site, licence allows {m}"
                  values={{ n: x.actual, m: allowed }}
                />{" "}
                <small>{dates(x.day)}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">{t("No day above the licence")}</p>
        )}
      </div>
    </Overlay>
  );
}
function Labour({ d, f, t, dates, go, hasPath, show, edit }) {
  const last = f.latest?.day ?? d.to,
    [picked, select] = useState(last),
    row =
      f.days.find((r) => r.day === picked) ??
      f.days.find((r) => r.day === last) ??
      f.days.at(-1),
    phone = usePhone();
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <div className="noteWho">
          <RecordLink
            onOpen={
              hasPath(registerPath)
                ? () => go(registerPath, "All", f.id, d.project)
                : null
            }
          >
            {f.name}
          </RecordLink>
          <small>{f.orders.map((o) => o.reference).join(", ")}</small>
        </div>
        <div className="noteBand">
          <div>
            <small>{t("Committed")}</small>
            <strong>{t("{n} workers", { n: row.committed })}</strong>
          </div>
          <span aria-hidden="true">
            <Users size={28} />
          </span>
        </div>
        <DeskSection
          title={dates(row.day)}
          icon={CalendarDays}
          summary={t(row.word)}
        >
          <Row label={t("On site")}>
            {row.actual == null
              ? t(row.word)
              : t("{n} workers", { n: row.actual })}
          </Row>
          <Row label={t("Shortfall")}>
            {row.shortfallBp == null ? (
              "—"
            ) : (
              <Word
                t={t}
                bad={row.short}
                text={percent(row.shortfallBp)}
                plain
              />
            )}
          </Row>
          {row.trades.length > 0 && <Trades row={row} t={t} />}
        </DeskSection>
      </section>
      <section className="noteCard">
        <DeskSection
          title={t("Workers a day")}
          icon={ClipboardCheck}
          summary={
            f.average == null ? null : t("Average {n}", { n: f.average })
          }
        >
          <Days rows={f.days} {...{ select, t, dates }} selected={row.day} />
          <p className="noteWords">
            {t(
              "The line is the committed number. A red bar is more than {limit} % short.",
              { limit: f.limitBp / 100 },
            )}
          </p>
          {f.notReported.length > 0 && (
            <p className="noteWords" role="status">
              {t("Not reported")}: {f.notReported.map(dates).join(", ")}
            </p>
          )}
        </DeskSection>
        <DeskSection title={t("Follow-up")} icon={ListChecks} initial={!phone}>
          <Step
            icon={IdCard}
            title={t("Check licence")}
            detail={
              f.licence.over.length
                ? t("{n} days above the licence", { n: f.licence.over.length })
                : f.licence.allowed == null
                  ? t("Not in the registration")
                  : t("Licence allows {n} workers", { n: f.licence.allowed })
            }
            open={() => edit("licence")}
          />
          <Step
            icon={BookCheck}
            title={t("Monthly proofs")}
            detail={t("PF, ESI, wages, licence and insurance")}
            open={() => show("Compliance")}
          />
          <Step
            icon={Wallet}
            title={t("Payment check")}
            detail={t("Every reason that holds a payment")}
            open={() => show("Payment check")}
          />
          <Step
            icon={Users}
            title={t("Committed labour")}
            detail={t("Numbers by trade, with every change")}
            open={() => edit("manpower")}
          />
          {d.can.wages && hasPath(debitPath + "/new") && (
            <Step
              icon={FileCheck2}
              title={t("Wages paid on behalf")}
              detail={t("Paid to their workers, taken back in the next bill")}
              open={() =>
                go(debitPath + "/new", "All", f.orders[0]?.id ?? "", d.project)
              }
            />
          )}
        </DeskSection>
      </section>
    </div>
  );
}
export default function SubLabour({ actor, scope, route, go, hasPath }) {
  const proofs = route.path === compliancePath,
    [rev, bump] = useState(0),
    [tab, turn] = useState(proofs ? "Compliance" : "Labour"),
    [popup, edit] = useState(""),
    phone = usePhone();
  const t = (k, values = {}) => say(actor.language, k, values),
    dates = (x) => (x ? day(x.slice(0, 10), actor.language) : "—");
  const { data: d, error } = useServerData(
    true,
    "ctr/sub-labour",
    scope || "all",
    undefined,
    String(rev),
  );
  const f = d?.firms.find((x) => x.id === route.id) ?? d?.firms[0],
    refresh = () => bump((n) => n + 1),
    show = (k) => {
      turn(k);
      window.scrollTo(0, 0);
    },
    open = (id) =>
      go(proofs ? compliancePath : labourPath, "All", id, d.project);
  const licence = f && (
      <button
        type="button"
        className="deskAction"
        onClick={() => edit("licence")}
      >
        <ArrowUpRight size={16} aria-hidden="true" />
        {t("Check licence")}
      </button>
    ),
    diary = d?.can.diary && f && (
      <button
        type="button"
        className="deskAction"
        onClick={() => edit("diary")}
      >
        <NotebookPen size={16} aria-hidden="true" />
        {t("Site diary")}
      </button>
    ),
    common = { t, dates, d, f, refresh, actor };
  return (
    <div className="jmsPage jmsStack notePage labourPage">
      <PageHeader
        title={t("Labour compliance")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => go("/ctr/sub", "All", "", d?.project ?? scope)}
        primary={licence}
        secondary={phone ? null : diary}
      />
      {d && (!scope || scope === "all") && (
        <select
          aria-label={t("Project")}
          value={d.project}
          onChange={(e) =>
            go(proofs ? compliancePath : labourPath, "All", "", e.target.value)
          }
        >
          {d.projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <DeskTabs label={t("Labour compliance")}>
        {tabs.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === tab}
            onClick={() => turn(k)}
          >
            {t(k)}
          </button>
        ))}
      </DeskTabs>
      {!d ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : !d.enabled ? (
        <p role="status">{t("Labour and compliance is switched off")}</p>
      ) : !f ? (
        <p role="status">{t("No subcontractor works in this project")}</p>
      ) : (
        <>
          {d.firms.length > 1 && (
            <Firms {...{ d, t, dates, open }} chosen={f.id} />
          )}
          {tab === "Labour" && (
            <Labour key={f.id} {...common} {...{ go, hasPath, show, edit }} />
          )}
          {tab === "Compliance" && <Compliance key={f.id} {...common} />}
          {tab === "Payment check" && <PaymentCheck key={f.id} {...common} />}
        </>
      )}
      {phone && diary && tab === "Labour" && (
        <PhoneActionBar t={t}>{diary}</PhoneActionBar>
      )}
      {popup === "licence" && f && (
        <Licence {...{ f, t, dates }} close={() => edit("")} />
      )}
      {popup === "diary" && f && (
        <DiaryForm
          {...common}
          close={() => edit("")}
          done={() => {
            edit("");
            refresh();
          }}
        />
      )}
      {popup === "manpower" && f && (
        <ManpowerForm
          {...common}
          close={() => {
            edit("");
            refresh();
          }}
        />
      )}
    </div>
  );
}
