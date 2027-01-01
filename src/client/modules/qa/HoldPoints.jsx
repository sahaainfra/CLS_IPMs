// The hold points of the ITPs, place by place, each with its state. The Quality Manager
// waives a point or opens it again here.
import { useState } from "react";
import { ListChecks, ShieldCheck } from "lucide-react";
import { cardsPath, holdsPath, holdStates, pointTypes } from "../../../shared/qa";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { holdsApi, PourTabs } from "./pourParts";
import { moment, registerPath, shortDay, StateWord } from "./rfiParts";
import { Reason } from "./testForms";
import { EntryForm } from "./testParts";
import { qaText } from "./words";
export default function HoldPoints({ actor, go, scope, hasPath }) {
  const t = qaText(actor.language),
    project = scope || "all",
    [f, set] = useState({ state: "", from: "", to: "" }),
    [search, find] = useState(""),
    [page, turn] = useState(1),
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    { data, error } = useServerData(
      true,
      holdsApi,
      "",
      {
        projectId: project,
        ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
        ...(search && { q: search }),
        ...(page > 1 && { page }),
      },
      String(version),
      true,
    ),
    narrow = (k) => (e) => {
      turn(1);
      set({ ...f, [k]: e.target.value });
    };
  return (
    <div className="sitePage">
      <PageHeader title={t("Hold points")} parent={t("Quality")} glyph={<ShieldCheck />} t={t} back={() => go("/home", "All", "", scope)} />
      <PourTabs at={holdsPath} {...{ go, project, t }} />
      <div className="siteScroll siteList">
        <Toolbar
          t={t}
          filterSheet
          active={Object.values(f).some(Boolean)}
          search={
            <input
              type="search"
              placeholder={t("Search a place")}
              aria-label={t("Search a place")}
              value={search}
              onChange={(e) => {
                turn(1);
                find(e.target.value);
              }}
            />
          }
          filters={
            <div className="siteForm">
              <label>
                {t("Status")}
                <select value={f.state} onChange={narrow("state")}>
                  <option value="">{t("All")}</option>
                  {Object.entries(holdStates).map(([k, label]) => (
                    <option key={k} value={k}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sitePair">
                <label>
                  {t("From")}
                  <input type="date" value={f.from} max={f.to || undefined} onChange={narrow("from")} />
                </label>
                <label>
                  {t("To")}
                  <input type="date" value={f.to} min={f.from || undefined} onChange={narrow("to")} />
                </label>
              </div>
            </div>
          }
        />
        {error && <ApiState error={error} t={t} />}
        {!data && !error && <p role="status">{t("Loading")}</p>}
        {data && !data.rows.length && (
          <p className="siteCard siteNote" role="status">
            {t("No hold point here")}
          </p>
        )}
        {data?.rows.map((r, n) => (
          <section className="siteCard" key={r.key} data-place={r.location}>
            <DeskSection
              title={r.location}
              icon={ListChecks}
              count={r.steps.filter((x) => ["DONE", "WAIVED"].includes(x.state)).length + " / " + r.steps.length}
              initial={n < 3}
            >
              <p className="siteNote">
                {[r.projectId, r.wbsCode, r.wbsName, r.elements.join(", ")].filter(Boolean).join(" · ")}
              </p>
              <ul className="siteLevels">
                {r.steps.map((x) => (
                  <Step key={x.id} {...{ x, act, t }} open={x.request && data.seesRequests && hasPath(registerPath) ? () => go(registerPath, "All", x.request.id, r.projectId) : null} />
                ))}
              </ul>
              {r.card && (
                <div className="siteButtons">
                  <button type="button" onClick={() => go(cardsPath, "All", r.card.id, r.projectId)}>
                    {t("Pour card")} {r.card.reference}
                  </button>
                </div>
              )}
            </DeskSection>
          </section>
        ))}
        {data && data.total > data.size && (
          <div className="siteActs">
            <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
              {t("Previous")}
            </button>
            <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
              {t("Next")}
            </button>
          </div>
        )}
      </div>
      {doing && (
        <Decide
          key={doing.x.id + doing.act}
          {...doing}
          t={t}
          close={() => act(null)}
          done={() => {
            act(null);
            bump(version + 1);
          }}
        />
      )}
    </div>
  );
}
const tone = { DONE: "CLEARED", WAIVED: "CLEARED" };
const Step = ({ x, act, open, t }) => (
  <li data-step={x.id} data-state={x.state}>
    <span>
      <b>{t(x.title)}</b>
      <small>
        {[t("Step") + " " + x.stepNo + " · " + x.itp, t(pointTypes[x.pointType]), x.plannedOn && shortDay(x.plannedOn), x.request?.waitingWith.join(", ")]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {x.waived && (
        <small>
          {t("Waived by")} {x.waived.by}, {moment(x.waived.at)} · {x.waived.reason}
        </small>
      )}
      {x.reopened && (
        <small className="siteGap">
          {t("Opened again by")} {x.reopened.by}, {moment(x.reopened.at)} · {x.reopened.reason}
        </small>
      )}
      {(open || x.canWaive || x.canReopen) && (
        <span className="pourActs">
          {open && (
            <button type="button" onClick={open}>
              {x.request.reference}
            </button>
          )}
          {x.canWaive && (
            <button type="button" onClick={() => act({ x, act: "waive" })}>
              {t("Waive")}
            </button>
          )}
          {x.canReopen && (
            <button type="button" onClick={() => act({ x, act: "reopen" })}>
              {t("Open again")}
            </button>
          )}
        </span>
      )}
    </span>
    <StateWord state={tone[x.state] ?? ""} word={x.stateWord} t={t} />
  </li>
);
function Decide({ x, act, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(act === "waive" ? "Waive the hold point" : "Open the hold point again")}
      press={act === "waive" ? "Waive" : "Open again"}
      save={(v, send) => send(`${holdsApi}/${x.id}/${act}`, { version: x.version, reason: v.reason })}
    >
      <p>
        <b>{t(x.title)}</b>
      </p>
      <p className="siteNote">
        {t(
          act === "waive"
            ? "The pour does not wait for this point any more. Your name and the reason stay on it."
            : "The inspection does not count any more. The pour card is held and the plant is locked until a new one is approved.",
        )}
      </p>
      <Reason t={t} />
    </EntryForm>
  );
}
