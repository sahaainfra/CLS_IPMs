// Billing type (ERP-146): how each part of every client contract is paid, the change of it
// through the protocol, and the types that this ERP has.
import { useState } from "react";
import { Shapes, SquareStack } from "lucide-react";
import { typesPath } from "../../../shared/billTypes";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { typeText } from "./typeWords";
import { ContractCard } from "./typeParts";
const home = "/bill/home",
  tabs = { "": "Contracts", types: "Types registered" };
export default function Types({ actor, route, go, scope, hasPath }) {
  const t = typeText(actor.language),
    phone = usePhone(),
    [turn, refresh] = useState(0),
    project = scope && scope !== "all" ? scope : "all",
    { data, error } = useServerData(true, "bill/types", "", { projectId: project }, String(turn), true),
    tab = Object.hasOwn(tabs, route.q ?? "") ? (route.q ?? "") : "";
  return (
    <div className="sitePage bookPage cbPage typePage">
      <PageHeader
        title={t("Billing type")}
        parent={t("Client billing")}
        glyph={<Shapes />}
        t={t}
        back={() => go(hasPath(home) ? home : "/home", "All", "", scope)}
      />
      <DeskTabs label={t("Billing type")}>
        {Object.entries(tabs).map(([q, label]) => (
          <button key={q} type="button" aria-pressed={tab === q} onClick={() => go(typesPath, "All", "", scope, q ? { q } : {})}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : tab === "types" ? (
        <Registered {...{ data, t }} />
      ) : !data.contracts.length ? (
        <p className="siteCard siteNote" role="status">
          {t("No approved client contract in this project yet.")}
        </p>
      ) : (
        <div className="typeGrid">
          {data.contracts.map((d) => (
            <ContractCard key={d.id} {...{ d, actor, phone, t }} types={data.types} asked={route.id} done={() => refresh((n) => n + 1)} />
          ))}
        </div>
      )}
    </div>
  );
}
const Registered = ({ data, t }) => (
  <section className="siteCard" data-types={data.types.length}>
    <DeskSection title={t("Types registered")} icon={SquareStack} count={data.types.length}>
      <ul className="bookDays">
        {data.types.map((x) => (
          <li key={x.key} data-type={x.key}>
            <span>
              <b>{t(x.label)}</b>
              <small>
                {t("Version")} {x.version} · {x.flag}
              </small>
              <small>{x.prompts.join(", ")}</small>
            </span>
            <span className="siteState" data-tone={x.on ? "good" : undefined}>
              {t(x.on ? "On" : "Off")}
            </span>
          </li>
        ))}
      </ul>
      <p className="siteNote">
        {t("Mixed is not a type: it is a contract whose parts carry different types.")} {t("How to add a type stands in")} {data.guide}
      </p>
    </DeskSection>
  </section>
);
