import { Plus } from "lucide-react";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { pages } from "../../../shared/estPages";
import { useServerData } from "../../platform/shell/useNavigation";
import { estText } from "./labels";
import { Pending, SelectEstimate } from "./common";
import { Import } from "./Import";
import { Sheets } from "./Sheets";
import { Delta, Comparison, Summary, Resources } from "./Reports";
import { Review } from "./Review";
import "./est.css";
import "./pages.css";
export default function Pages(props) {
  const { route, actor, scope, go } = props;
  const path = route.path.slice(5),
    t = estText(actor.language);
  const [attempt, retry] = useState(0),
    [notice, set] = useState("");
  const { data, error } = useServerData(
    actor.userId,
    "est/" + path,
    scope,
    route.id ? { id: route.id } : undefined,
    String(attempt),
  );
  const reload = (message = "") => {
    retry(attempt + 1);
    set(message);
  };
  const row = data?.selected;
  const phone = usePhone();
  const list = path === "bbs" || path === "takeoffs";
  const sheet = route.q !== "new" && data?.rows?.[0];
  const editor = path === "bbs/sheet" || path === "takeoff";
  const target =
    path === "takeoff"
      ? "takeoffs"
      : path === "bbs/sheet"
        ? "bbs"
        : "estimates";
  const create = list && !!data?.wbs.length && (
    <button
      className="primary"
      aria-label={t("New sheet")}
      onClick={() =>
        go(
          path === "bbs" ? "/est/bbs/sheet" : "/est/takeoff",
          "All",
          "",
          scope,
          { q: "new" },
        )
      }
    >
      {phone ? <Plus size={18} /> : t("New sheet")}
    </button>
  );
  function content() {
    if (!data || error)
      return <Pending error={error} reload={() => reload()} t={t} />;
    if (path === "bbs-summary") return <Summary data={data} t={t} />;
    if (path.startsWith("mto-")) return <Delta rows={data.rows} t={t} />;
    if (!data.options)
      return (
        <Sheets key={route.id + route.q} {...props} {...{ t, data, reload }} />
      );
    if (!row) return <p>{t("No matching records")}</p>;
    return (
      <>
        {path === "compare" ? (
          <Comparison data={data} t={t} />
        ) : path === "resources" ? (
          <Resources data={data} t={t} />
        ) : path === "import" ? (
          <Import key={row.id} actor={actor} r={row} t={t} go={go} />
        ) : (
          <Review
            key={row.id + path}
            {...{ data, t, go, reload }}
            bid={path === "bid-price"}
          />
        )}
      </>
    );
  }
  return (
    <section className="estRecords estPages stack">
      <PageHeader
        t={t}
        title={t(pages.find(([p]) => p === route.path)[1])}
        status={editor && sheet && sheet.code + " · v" + sheet.version}
        parent={t(editor ? "Back" : "Estimates")}
        back={() => go("/est/" + target, "All", "", scope)}
        primary={phone ? null : create}
        icon={phone ? create : null}
        secondary={
          row && data.options && <SelectEstimate {...props} data={data} t={t} />
        }
        more={
          list &&
          (path === "bbs" ? (
            <button onClick={() => go("/est/bbs-summary", "All", "", scope)}>
              {t("Summary")}
            </button>
          ) : (
            <>
              <button onClick={() => go("/est/mto-delta", "All", "", scope)}>
                {t("Revision delta report")}
              </button>
              <button
                onClick={() => go("/est/mto-explosion", "All", "", scope)}
              >
                {t("Material requirement explosion")}
              </button>
            </>
          ))
        }
      />
      {notice && <p role="status">{notice}</p>}
      {content()}
    </section>
  );
}
