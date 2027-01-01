import { Factory, Truck, Wallet, WalletCards } from "lucide-react";
import { useState } from "react";
import {
  payrollPlantPath,
  payrollPlantTabs,
} from "../../../../shared/finPayrollPlant";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Loaded, Period } from "../centres/parts";
import { finText } from "../words";
import { MachineChecks } from "./MachineChecks";
import { PayrollChecks } from "./PayrollChecks";
import { PlantChecks } from "./PlantChecks";
import "./payrollPlant.css";
// Staff, machines and concrete reach the books by themselves. This page shows a
// month of each beside its papers. Nothing is entered here.
const bodies = {
  "": PayrollChecks,
  machines: MachineChecks,
  "batching-plant": PlantChecks,
};
const icons = { "": Wallet, machines: Truck, "batching-plant": Factory };
export default function PayrollPlant({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    wide = !usePhone(899),
    tab = Object.hasOwn(bodies, route.q ?? "") ? (route.q ?? "") : "",
    [month, choose] = useState(null),
    page = useServerData(
      true,
      "fin/payroll-plant/" + (tab || "payroll"),
      "",
      { projectId: scope || "all", ...(month && { month }) },
      "",
      true,
    ),
    Body = bodies[tab];
  return (
    <div className="accPage centrePage payPlant" data-tab={tab || "payroll"}>
      <PageHeader
        title={t("Payroll and plant in the books")}
        parent={t("Accounts")}
        t={t}
        glyph={<WalletCards />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
      />
      <div className="postBar">
        <DeskTabs label={t("Payroll and plant in the books")}>
          {payrollPlantTabs.map(([q, label]) => {
            const Icon = icons[q];
            return (
              <button
                key={q}
                type="button"
                aria-pressed={tab === q}
                onClick={() =>
                  go(payrollPlantPath, "All", "", scope, q ? { q } : {})
                }
              >
                <Icon size={16} aria-hidden="true" />
                {t(label)}
              </button>
            );
          })}
        </DeskTabs>
        <Period value={month ?? page.data?.month ?? ""} {...{ choose, lang, t }} />
      </div>
      <Loaded key={tab} of={page} t={t}>
        {(d) => <Body {...{ d, wide, lang, t }} />}
      </Loaded>
    </div>
  );
}
