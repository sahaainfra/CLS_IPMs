// My work desk: the queue of the work that is assigned, with its counts and
// filters, and the item beside it. On a phone the item is a page of its own.
import { useEffect, useState } from "react";
import { CalendarDays, ClipboardList, MessagesSquare, Plus } from "lucide-react";
import {
  deskFilters,
  deskPath,
  deskScopes,
  deskTabs,
  planningPath,
} from "../../../shared/siteDesk";
import { approvalsPath } from "../../../shared/siteApprovals";
import { requestsPath } from "../../../shared/siteRequisitions";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { AssignWork } from "./DeskAction";
import { DeskItem, ItemWait, useItem } from "./DeskItem";
import { ItemState, shortDay, SiteQueue } from "./deskParts";
import RequestsTab from "./RequestsTab";
import { productivityPath } from "../../../shared/siteProductivity";
import { ProductivityTile } from "./productivityParts";
import { siteText } from "./words";
export function DeskRow({ row, open, current, t }) {
  return (
    <li>
      <button
        type="button"
        className="workRow sitePick deskRow"
        data-ref={row.reference}
        aria-current={current ? "true" : undefined}
        onClick={() => open(row)}
      >
        <span>
          <small>
            {row.projectId} · {row.reference} · {t("Due")} {shortDay(row.due)}
            {row.dueTime ? " " + row.dueTime : ""}
          </small>
          <b>{row.title}</b>
          <small>
            {row.owner.id === row.holder.id
              ? row.holder.name
              : row.owner.name + " → " + row.holder.name}
            {row.hours !== null && " · " + row.hours + " " + t("h")}
            {row.newComments > 0 &&
              " · " + t("New comments") + " " + row.newComments}
          </small>
        </span>
        <ItemState row={row} t={t} />
      </button>
    </li>
  );
}
// The menu entry Requisitions from site opens the desk at its Requests.
export const RequestsDesk = (props) => <WorkDesk {...props} start="requests" />;
export default function WorkDesk({
  actor,
  go,
  route,
  scope,
  hasPath,
  start = "monitoring",
}) {
  const t = siteText(actor.language),
    phone = usePhone(699),
    [version, bump] = useState(0),
    [tab, pick] = useState(start),
    [filter, narrow] = useState("open"),
    [whose, choose] = useState("all"),
    [owner, person] = useState(""),
    [oldest, order] = useState(false),
    [search, find] = useState(""),
    [offset, move] = useState(0),
    [assigning, assign] = useState(false),
    project = scope || "all",
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(
      true,
      "site/desk",
      "",
      {
        projectId: project,
        tab,
        filter,
        scope: whose,
        ...(owner && { owner }),
        ...(oldest && { oldest: 1 }),
        ...(search && { q: search }),
        ...(offset && { offset }),
      },
      String(version),
      true,
    ),
    id = route.id || (!phone && data?.rows[0]?.id) || "",
    item = useItem(id, String(version));
  // What the phone sent later shows here without a new visit.
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  // An item opens at its top, however far the queue was scrolled.
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  const reset = (fn) => (v) => {
      move(0);
      fn(v);
    },
    open = (row) => go(deskPath, "All", row.id, project),
    makers = data?.projects.filter((p) => p.canCreate) ?? [];
  const detail = item.data ? (
    <DeskItem
      key={item.data.id}
      {...{ actor, phone, go, refresh, t }}
      d={item.data}
    />
  ) : (
    id && <ItemWait error={item.error} t={t} />
  );
  const lone = phone && route.id,
    // An item stays open beside the queue also when it has left the list.
    beside = !phone && (route.id || data?.rows.length > 0) && detail;
  return (
    <div className="sitePage">
      <PageHeader
        title={t(start === "requests" ? "Requisitions from site" : "My work desk")}
        parent={t("Site work")}
        glyph={<ClipboardList />}
        t={t}
        back={() =>
          lone
            ? go(deskPath, "All", "", project)
            : go("/home", "All", "", scope)
        }
        primary={
          makers.length > 0 && !lone ? (
            <button
              type="button"
              className="siteView"
              onClick={() => assign(true)}
            >
              <Plus size={16} aria-hidden="true" />
              {t("Assign work")}
            </button>
          ) : null
        }
        secondary={
          hasPath(planningPath) && !phone ? (
            <button
              type="button"
              className="siteView"
              onClick={() => go(planningPath, "All", "", project)}
            >
              <CalendarDays size={16} aria-hidden="true" />
              {t("Daily planning")}
            </button>
          ) : null
        }
      />
      <SiteQueue actor={actor} project={project} />
      {lone ? (
        detail
      ) : !data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <DeskTabs label={t("My work desk")}>
            {Object.entries(deskTabs).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                data-tab={k}
                onClick={() => reset(pick)(k)}
              >
                {t(label)} {data.counts[k]}
              </button>
            ))}
            {phone && hasPath(planningPath) && (
              <button
                type="button"
                onClick={() => go(planningPath, "All", "", project)}
              >
                {t("Daily planning")}
              </button>
            )}
          </DeskTabs>
          <Toolbar
            t={t}
            active={filter !== "open" || whose !== "all" || !!owner || oldest}
            search={
              <input
                type="search"
                placeholder={t("Search work")}
                aria-label={t("Search work")}
                value={search}
                onChange={(e) => reset(find)(e.target.value)}
              />
            }
            filters={
              <>
                <select
                  aria-label={t("Whose work")}
                  value={whose}
                  onChange={(e) => reset(choose)(e.target.value)}
                >
                  {Object.entries(deskScopes).map(([k, label]) => (
                    <option key={k} value={k}>
                      {t(label)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("Person")}
                  value={owner}
                  onChange={(e) => reset(person)(e.target.value)}
                >
                  <option value="">{t("Every person")}</option>
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </>
            }
            tabs={
              <DeskTabs label={t("Filters")}>
                {Object.entries(deskFilters).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={filter === k}
                    data-filter={k}
                    onClick={() => reset(narrow)(k)}
                  >
                    {t(label)} {data.filters[k]}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={oldest}
                  onClick={() => reset(order)(!oldest)}
                >
                  {t("Oldest pending")}
                </button>
              </DeskTabs>
            }
          />
          {tab === "requests" && hasPath(requestsPath) && (
            <RequestsTab
              {...{ actor, project, refresh, t }}
              version={String(version)}
              open={(r) => go(deskPath, "All", r.item.id, r.projectId)}
            />
          )}
          {tab === "chat" && hasPath(approvalsPath) && (
            <div className="siteButtons">
              <button
                type="button"
                onClick={() => go(approvalsPath, "All", "", project, { q: "group" })}
              >
                <MessagesSquare size={15} aria-hidden="true" />
                {t("Site work group")}
              </button>
            </div>
          )}
          <div className={"siteSplit" + (beside ? "" : " siteLone")}>
            <section className="siteCard">
              {data.rows.length ? (
                <ul className="siteRows">
                  {data.rows.map((row) => (
                    <DeskRow
                      key={row.id}
                      row={row}
                      open={open}
                      current={!phone && row.id === id}
                      t={t}
                    />
                  ))}
                </ul>
              ) : (
                <p className="siteNote" role="status">
                  {t("No work here")}
                </p>
              )}
              {(offset > 0 || data.total > offset + data.limit) && (
                <div className="siteActs">
                  <button
                    type="button"
                    disabled={!offset}
                    onClick={() => move(Math.max(0, offset - data.limit))}
                  >
                    {t("Previous")}
                  </button>
                  <button
                    type="button"
                    disabled={offset + data.limit >= data.total}
                    onClick={() => move(offset + data.limit)}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </section>
            {beside}
          </div>
          {hasPath(productivityPath) && start !== "requests" && (
            <ProductivityTile {...{ t, project, go }} />
          )}
        </>
      )}
      {assigning && (
        <AssignWork
          {...{ actor, project, t }}
          projects={makers}
          close={() => assign(false)}
          done={(answer) => {
            assign(false);
            refresh();
            if (answer.result?.id)
              go(deskPath, "All", answer.result.id, project);
          }}
        />
      )}
    </div>
  );
}
