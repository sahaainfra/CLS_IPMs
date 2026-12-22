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
        <SelectEstimate {...props} data={data} t={t} />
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
      <div className="heading">
        <h1>{t(pages.find(([p]) => p === route.path)[1])}</h1>
        <button onClick={() => go("/est/estimates", "All", "", scope)}>
          {t("Estimates")}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {content()}
    </section>
  );
}
