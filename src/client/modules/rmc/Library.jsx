import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { rmcText } from "./labels";
import { State } from "./Tools";
import { money } from "./Power";
export default function Library({ actor, scope, route, go, hasPath }) {
  const t = rmcText(actor.language),
    [rev, set] = useState(0);
  const { plantId, period } = route.listParams;
  const { data, error } = useServerData(
    actor.userId,
    "est/rates",
    scope,
    { ...(plantId && { plantId }), ...(period && { month: period }) },
    String(rev),
  );
  return (
    <section className="rmcRegister rmcOps stack">
      <div className="heading">
        <h1>{t("Rate library")}</h1>
        {hasPath("/rmc/power-staff") && (
          <button onClick={() => go("/rmc/power-staff", "All", "", scope)}>
            {t("Materials, power and staff")}
          </button>
        )}
      </div>
      {!data ? (
        <State error={error} t={t} retry={() => set(rev + 1)} />
      ) : !data.rows.length ? (
        <p>{t("No matching records")}</p>
      ) : (
        data.rows.map((r) => (
          <article key={r.id} className="panel padBox stack">
            <div className="heading">
              <h2>{r.name}</h2>
              <b>
                {money(r.ratePaise)}/{r.unit}
              </b>
            </div>
            <p>
              {r.projectId} · {r.region} · {r.source} · {r.effective}
            </p>
          </article>
        ))
      )}
    </section>
  );
}
