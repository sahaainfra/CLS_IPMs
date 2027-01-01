import {
  ArrowRight,
  Clock3,
  Grid3x3,
  History,
  Layers,
  ReceiptIndianRupee,
  ListChecks,
  TriangleAlert,
} from "lucide-react";
import {
  count,
  hirePath,
  homePath,
  measure,
  monthName,
  movesPath,
  ownerships,
  pieceStates,
  registerPath,
} from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { BudgetCompare } from "../../platform/workdesk/BudgetCompare";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useServerData } from "../../platform/shell/useNavigation";
import { Line, Page, State, paperTone, pieces, square } from "./parts";
import { shutText } from "./words";
export { homePath };
const names = { OWN: "Our own shuttering", RENTED: "Rented shuttering" };
export default function Home({ actor, go, scope, hasPath }) {
  const t = shutText(actor.language),
    phone = usePhone(),
    projectId = scope || "all",
    { data, error } = useServerData(
      true,
      "shut/home",
      "",
      { projectId },
      "",
      true,
    ),
    start = data?.canMove && (
      <button
        type="button"
        className="primary"
        onClick={() => go(movesPath, "All", "", scope, { q: "new" })}
      >
        {t("New movement")}
      </button>
    ),
    paper = (r) => (
      <Line
        key={r.id}
        title={r.reference + " · " + t(r.kindLabel)}
        facts={[
          r.what,
          [fullDate(r.day), [r.from, r.to].filter(Boolean).join(" → ")]
            .filter(Boolean)
            .join(" · "),
        ]}
        figure={r.pieces ? pieces(r.pieces, "nos", t) : square(r.squareMilli)}
        state={<State tone={paperTone(r.state)}>{t(r.label)}</State>}
        open={() => go(movesPath, "All", r.id, r.project)}
      />
    );
  return (
    <Page
      title={t("Shuttering")}
      parent={t("Stores")}
      back={() => go(hasPath("/inv") ? "/inv" : "/home", "All", "", scope)}
      glyph={<Grid3x3 />}
      primary={start || null}
      phoneAction
      {...{ t, data, error }}
    >
      {data && (
        <>
          {data.off.length > 0 && (
            <p className="enggNote" role="status">
              {t("The register is switched off")}: {data.off.join(", ")}
            </p>
          )}
          {data.idle.total > 0 && (
            <section className="enggCard shutIdle" aria-label={t("Idle rented pieces")}>
              <h2>
                <TriangleAlert size={18} aria-hidden="true" />
                <span>{t("Idle rented pieces")}</span>
                <b className="num">{pieces(data.idle.milli, "nos", t)}</b>
              </h2>
              <p>
                {t("We pay rent and do not use them")}
                {data.idle.dayPaise > 0 &&
                  " · " + cash(data.idle.dayPaise) + " " + t("a day")}
              </p>
              <div className="shutLines">
                {data.idle.rows.map((r) => (
                  <Line
                    key={r.id}
                    title={r.item}
                    facts={[r.place + " · " + r.vendor]}
                    figure={pieces(r.milli, r.unitLabel, t)}
                    small={r.days + " " + t("days")}
                    tone="bad"
                    open={() =>
                      go(registerPath, "All", r.itemId, r.project, {
                        tab: "items",
                      })
                    }
                  />
                ))}
              </div>
            </section>
          )}
          <div className="shutSides">
            {Object.keys(ownerships).map((k) => (
              <Side
                key={k}
                own={k}
                side={data.sides[k]}
                t={t}
                open={(state) =>
                  go(registerPath, "All", "", scope, {
                    q: [k, state].join("~"),
                  })
                }
              />
            ))}
          </div>
          {(data.cost || data.due.length > 0) && (
            <section className="enggCard" data-hire>
              <DeskSection title={t("Shuttering hire and cost")} icon={ReceiptIndianRupee}>
                <div className="shutLines">
                  {data.cost && (
                    <Line
                      title={t("A m² for each use")}
                      facts={[data.cost.item]}
                      figure={cash(data.cost.squarePaise)}
                      open={() => go(hirePath, "All", "", scope, { tab: "costs" })}
                    />
                  )}
                  {data.due.map((d) => (
                    <Line
                      key={d.project + d.vendorId}
                      title={d.vendor + " · " + monthName(d.period)}
                      facts={[t("No bill for the last month yet")]}
                      figure={d.expectedPaise !== undefined && cash(d.expectedPaise)}
                      small={d.expectedPaise !== undefined && t("Our figure")}
                      open={() => go(hirePath, "All", "", d.project)}
                    />
                  ))}
                </div>
              </DeskSection>
            </section>
          )}
          <div className="shutSides">
            <section className="enggCard">
              <DeskSection
                title={t("Waiting papers")}
                icon={Clock3}
                count={data.waiting.total}
              >
                <div className="shutLines">
                  {data.waiting.rows.map(paper)}
                  {!data.waiting.rows.length && (
                    <p className="enggNote shutEmpty">
                      {t("No damage, loss or transfer waits")}
                    </p>
                  )}
                </div>
              </DeskSection>
            </section>
            <section className="enggCard">
              <DeskSection title={t("Latest movements")} icon={History}>
                <div className="shutLines">{data.recent.map(paper)}</div>
                <div className="shutMore">
                  <button
                    type="button"
                    onClick={() => go(movesPath, "All", "", scope)}
                  >
                    <ListChecks size={16} aria-hidden="true" />
                    {t("All movements")}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </DeskSection>
            </section>
          </div>
          {data.compare.length > 0 && (
            <BudgetCompare
              module="shut"
              scope={scope}
              actor={actor}
              rows={data.compare}
              t={t}
            />
          )}
          {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
        </>
      )}
    </Page>
  );
}
// Pieces and m² of one side, state by state. A state opens the register there.
function Side({ own, side, open, t }) {
  return (
    <section className="enggCard shutSide" data-owner={own} aria-label={t(names[own])}>
      <header>
        <span>
          <small>{t(names[own])}</small>
          <strong>{pieces(side.pieces, "nos", t)}</strong>
        </span>
        <span>
          <small>{t("Shuttering area")}</small>
          <b className="num">
            {side.squareMilli ? measure(side.squareMilli) + " m²" : "—"}
          </b>
        </span>
        <Layers size={24} aria-hidden="true" />
      </header>
      <ul>
        {Object.entries(side.states)
          .filter(
            ([k, v]) =>
              ["IN_USE", "READY", "REPAIR"].includes(k) ||
              v.pieces ||
              v.squareMilli,
          )
          .map(([k, v]) => {
            const idle = own === "RENTED" && k === "READY" && v.pieces > 0;
            return (
              <li key={k}>
                <button
                  type="button"
                  className="shutState"
                  data-tone={idle ? "bad" : undefined}
                  onClick={() => open(k)}
                >
                  <span>{t(idle ? "Ready, idle" : pieceStates[k])}</span>
                  <small className="num">
                    {v.squareMilli ? square(v.squareMilli) : ""}
                  </small>
                  <b className="num">{count(v.pieces)}</b>
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
