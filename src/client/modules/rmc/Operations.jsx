import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { Plus, Search, ScanLine } from "lucide-react";
import Reconcile from "./Reconcile";
import { useEffect, useState } from "react";
import { pageFor } from "../../../shared/rmcPages";
import { metrics, pathFor } from "../../../shared/rmc";
import { useSiteData } from "./site";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { rmcText } from "./labels";
import { displayError } from "../../../shared/words/serverWording";
import Register from "./Register";
import Control from "./Control";
import { Entry, addTitle } from "./Entry";
import { Receipt, Scan, Trips, TicketCard } from "./Delivery";
import { Facts, Output, Pending, State, fmt, write, url } from "./Tools";
import "./rmc.css";
import "./operations.css";
import "../../platform/workdesk/dashboard.css";

function Detail({ ctx, row }) {
  const { actor, t, open, go, page, route, refresh, data } = ctx,
    key = page.key;
  const [error, fail] = useState("");
  if (route.tab === "edit" && row.editable)
    return <Entry {...{ ctx, row }} cancel={() => open(row.id)} />;
  async function act(action) {
    try {
      await write(ctx, url(key, row.id) + "/" + action, {
        projectId: row.projectId,
        version: row.version,
      });
      if (action === "discard") open("");
      refresh();
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <article className="panel padBox stack rmcDetail">
      <div className="heading">
        <h2>{row.title}</h2>
        {route.id && <button onClick={() => open("")}>{t("Back")}</button>}
      </div>
      <b>
        {row.projectId} · {t(row.state)}
      </b>
      <span className="rmcMeta">{row.meta}</span>
      {key === "batches" && <b>{t("Theoretical / actual / variance (kg)")}</b>}
      <Facts facts={row.facts} t={t} />
      {row.editable && (
        <div className="chips">
          <button onClick={() => open(row.id, { tab: "edit" })}>
            {t("Edit")}
          </button>
          <button className="primary" onClick={() => act("submit")}>
            {t("Submit for approval")}
          </button>
          {key === "requisitions" && !row.approval && (
            <button onClick={() => act("discard")}>{t("Give up the draft")}</button>
          )}
        </div>
      )}
      {key === "requisitions" && row.lock.stop && ["DRAFT", "SUBMITTED", "APPROVED"].includes(row.approval ?? "DRAFT") && (
        <small>{displayError({ message: row.lock.stop }, actor.language)}</small>
      )}
      {["production", "requisitions"].includes(key) &&
        row.approval === "APPROVED" &&
        !["Closed", "Fulfilled"].includes(row.state) && (
          <div className="chips">
            <button
              onClick={() => go("/rmc/control", "All", row.id, row.projectId)}
            >
              {t("Batch plan")}
            </button>
            {row.schedule && key === "requisitions" && (
              <button onClick={() => act("close")}>{t("Close request")}</button>
            )}
          </div>
        )}
      {error && <span role="alert">{t(error)}</span>}
      {["delivery-tickets", "receipt"].includes(key) && data.delivery && (
        <Receipt key={row.version} {...{ ctx, row }} />
      )}
      {navigator.onLine && row.docType && (
        <ApprovalProtocol
          docType={row.docType}
          docId={row.id}
          language={actor.language}
          onChange={refresh}
        />
      )}
      {route.id && <Output ctx={ctx} rows={[row]} single />}
    </article>
  );
}
const pageSize = 20;
function List({ ctx }) {
  const { page, t, data, query, open, route } = ctx;
  const [search, set] = useState(query.search || "");
  const next = (key, value) => open("", { ...query, [key]: value, page: "1" });
  const count = Math.max(1, Math.ceil(data.total / pageSize));
  const n = Math.max(
    1,
    Math.min(count, parseInt(route.listParams.page, 10) || 1),
  );
  const visible = data.rows.slice((n - 1) * pageSize, n * pageSize);
  return (
    <>
      <form
        className="rmcSearch"
        onSubmit={(e) => {
          e.preventDefault();
          next("search", search.trim());
        }}
      >
        <Toolbar
          t={t}
          active={!!(query.status || query.sort)}
          search={
            <>
              <input
                type="search"
                placeholder={t("Search")}
                aria-label={t("Search")}
                value={search}
                onChange={(e) => set(e.target.value)}
              />
              <button aria-label={t("Search")}>
                <Search size={17} />
              </button>
            </>
          }
          filters={
            <>
              <select
                aria-label={t("Status")}
                value={query.status || ""}
                onChange={(e) => next("status", e.target.value)}
              >
                <option value="">{t("All statuses")}</option>
                {data.states.map((state) => (
                  <option key={state} value={state}>
                    {t(state)}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("Sort")}
                value={query.sort || ""}
                onChange={(e) => next("sort", e.target.value)}
              >
                <option value="">{t("Default order")}</option>
                <option value="title">{t("Name")}</option>
                <option value="project">{t("Project")}</option>
                <option value="latest">{t("Latest first")}</option>
              </select>
            </>
          }
        />
      </form>
      <div className="rmcCount">
        <strong>
          {fmt(data.total)} {t(data.total === 1 ? "record" : "records")}
        </strong>
      </div>
      {!data.total ? (
        <p>{t("No matching records")}</p>
      ) : (
        <section className="panel worklist">
          {visible.map((r) => (
            <WorkRow
              key={r.id}
              selected={route.id === r.id}
              row={{
                title: r.title,
                meta: r.meta,
                date: r.projectId,
                label: t(r.state),
                status:
                  r.noPhoto || r.state === "Over limit"
                    ? "Late"
                    : r.state === "APPROVED"
                      ? "Done"
                      : "Progress",
              }}
              onClick={() => open(r.id)}
            />
          ))}
        </section>
      )}
      <Output ctx={ctx} rows={data.rows} />
      {count > 1 && (
        <nav className="chips">
          <button
            disabled={n === 1}
            onClick={() => open("", { page: String(n - 1) })}
          >
            {t("Previous")}
          </button>
          {fmt(n)} / {fmt(count)}
          <button
            disabled={n === count}
            onClick={() => open("", { page: String(n + 1) })}
          >
            {t("Next")}
          </button>
        </nav>
      )}
      {page.key === "delivery-tickets" && data.delivery && <Trips ctx={ctx} />}
    </>
  );
}
function RegisterPage({ ctx, row, error }) {
  const { route, data, t, refresh } = ctx;
  const [wide, resize] = useState(() => window.innerWidth >= 1024);
  useEffect(() => {
    const update = () => resize(window.innerWidth >= 1024);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const n = Math.max(1, parseInt(route.listParams.page, 10) || 1);
  const record = route.id
    ? row
    : navigator.onLine
      ? data.rows[(n - 1) * pageSize]
      : null;
  const detail = record ? (
    <Detail key={record.id} ctx={ctx} row={record} />
  ) : route.id ? (
    <State error={error} retry={refresh} t={t} />
  ) : null;
  if (!wide || route.tab === "edit")
    return route.id ? detail : <List ctx={ctx} />;
  return (
    <div className="rmcSplit">
      <div className="stack">
        <List ctx={ctx} />
      </div>
      {detail}
    </div>
  );
}
function Home({ ctx }) {
  const { t, go, scope, data, actor } = ctx;
  // Warm site forms during the current authenticated session.
  const maker = actor.permissions.includes("rmc.requisition.create");
  useSiteData(actor, maker, "rmc/requisitions", scope, {}, "");
  useSiteData(
    actor,
    maker && scope !== "all",
    "workflow/protocol",
    scope,
    { preview: "1", docType: "RMC_REQUISITION" },
    "",
  );
  return (
    <>
      <nav className="chips">
        {actor.permissions.includes("rmc.requisition.create") && (
          <button
            className="primary"
            onClick={() =>
              go("/rmc/requisitions", "All", "", scope, { tab: "new" })
            }
          >
            {t("Ask for concrete")}
          </button>
        )}
        <button onClick={() => go("/rmc/control", "All", "", scope)}>
          {t("Plant control room")}
        </button>
        {data.delivery && (
          <button onClick={() => go("/rmc/receipt", "All", "", scope)}>
            {t("Receive truck")}
          </button>
        )}
      </nav>
      <div className="rmcGrid">
        {data.rows
          .filter((r) => r.lane >= 0 && r.lane < 4)
          .map((row) => (
            <TicketCard key={row.id} {...{ ctx, row }} />
          ))}
      </div>
    </>
  );
}
function Page(props) {
  const { actor, route, go, scope, siteHome } = props;
  const page = pageFor(
      siteHome
        ? props.hasPath("/rmc/receipt")
          ? "receipt"
          : "requisitions"
        : route.path.split("/").pop(),
    ),
    key = page.key;
  const t = rmcText(actor.language),
    [attempt, increment] = useState(0),
    refresh = () => increment((x) => x + 1);
  const query = Object.fromEntries(
    Object.entries(route.listParams).filter(
      ([k, v]) => v && ["search", "sort", "status"].includes(k),
    ),
  );
  const { data, error } = useSiteData(
    actor,
    true,
    key === "production" ? "rmc/production/board" : "rmc/" + key,
    scope,
    query,
    String(attempt),
  );
  const detail = !!route.id && key !== "control" && key !== "cost-report";
  const result = useSiteData(
    actor,
    detail,
    url(key, route.id),
    scope,
    undefined,
    String(attempt),
  );
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  const open = (id = "", opts = {}, project = scope) =>
    go(page.path, "All", id, project, {
      ...query,
      ...(route.listParams.page ? { page: route.listParams.page } : {}),
      ...opts,
    });
  const row =
    detail && navigator.onLine
      ? result.data
      : data?.rows.find((r) => r.id === route.id);
  const ctx = { ...props, open, t, page, data, refresh, query, attempt };
  const phone = usePhone();
  const [scan, setScan] = useState(false);
  const adding = route.tab === "new" && !!data?.create.length;
  const request =
    key === "control" && actor.permissions.includes("rmc.requisition.create");
  const caption = t(request ? "Ask for concrete" : addTitle[key] || "New");
  const add = !siteHome &&
    (request || (!adding && !route.id && !!data?.create.length)) && (
      <button
        className="primary"
        aria-label={caption}
        onClick={() =>
          request
            ? go("/rmc/requisitions", "All", "", scope, { tab: "new" })
            : open("", { tab: "new" })
        }
      >
        {phone ? <Plus size={18} /> : caption}
      </button>
    );
  return (
    <section className="stack rmcRegister rmcOps">
      <PageHeader
        t={t}
        parent={t(siteHome ? "Home" : "Plant home")}
        title={t(
          siteHome
            ? "Plant home"
            : key === "receipt"
              ? "Receive truck"
              : page.label,
        )}
        back={() =>
          siteHome
            ? go("/home")
            : route.id || adding
              ? open("")
              : go("/rmc/home", "All", "", scope)
        }
        icon={
          key === "receipt" ? (
            <button
              aria-label={t("Scan · Photo")}
              aria-expanded={scan}
              onClick={() => setScan(!scan)}
            >
              {phone ? <ScanLine size={18} /> : t("Scan · Photo")}
            </button>
          ) : phone ? (
            add
          ) : null
        }
        primary={phone ? null : add}
        secondary={
          ["costing", "cost-report"].includes(key) &&
          props.hasPath("/rmc/power-staff") && (
            <button onClick={() => go("/rmc/power-staff", "All", "", scope)}>
              {t("Materials, power and staff")}
            </button>
          )
        }
      />
      <Pending ctx={ctx} />
      {key === "consumption" && (
        <b>{t("Theoretical / actual / variance (kg)")}</b>
      )}
      {key === "receipt" && scan && (
        <Scan ctx={ctx} close={() => setScan(false)} />
      )}
      {!data ? (
        <State error={error} retry={refresh} t={t} />
      ) : siteHome ? (
        <Home ctx={ctx} />
      ) : key === "control" ? (
        <Control ctx={ctx} />
      ) : adding ? (
        <Entry ctx={ctx} row={null} cancel={() => open("")} />
      ) : (
        <RegisterPage ctx={ctx} row={row} error={result.error} />
      )}
    </section>
  );
}
export default function Operations(props) {
  const { route } = props;
  if (route.path === "/rmc/consumption" && !route.id)
    return <Reconcile {...props} />;
  if (Object.hasOwn(metrics, route.q) && pathFor(route.q) === route.path)
    return <Register {...props} />;
  return <Page {...props} />;
}
