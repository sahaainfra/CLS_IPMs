import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { plantText } from "./labels";
import "./plant.css";
export default function ApprovalMatrix({ actor, go }) {
  const t = plantText(actor.language);
  const [version, reload] = useState(0),
    [failed, fail] = useState("");
  const { data, error } = useServerData(
    actor.userId,
    "workflow/definitions",
    "",
    undefined,
    String(version),
  );
  async function activate(id) {
    try {
      await api(
        "workflow/definitions/" + encodeURIComponent(id) + "/activate",
        { method: "POST", body: {} },
      );
      reload(version + 1);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <section className="plantRegister plantOps stack">
      <PageHeader
        t={t}
        title={t("Approval Matrix")}
        parent={t("Company")}
        back={() => go("/core/home")}
      />
      {error && <ApiState error={error} t={t} />}
      {failed && <p role="alert">{failed}</p>}
      {data
        ?.filter((d) => d.chain === "PLANT_LOG")
        .map((d) => (
          <article key={d.id} className="panel padBox stack">
            <h2>
              {t("Equipment log verification")} · {t("v")}{d.revision}
            </h2>
            <ol className="plantChain">
              {d.steps.map((s) => (
                <li key={s.code}>
                  {t(s.label)} · {s.role}
                </li>
              ))}
            </ol>
            {d.active ? (
              <strong>{t("Active")}</strong>
            ) : (
              <button onClick={() => activate(d.id)}>{t("Activate")}</button>
            )}
          </article>
        ))}
    </section>
  );
}
