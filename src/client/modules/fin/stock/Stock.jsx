// Stock in the books (ERP-178): what each store is worth and whether the books say the same,
// the material at the works, what was used against what should have been used, and the slow
// stock. The server reads all of it; nothing is entered here.
import { Boxes, HardHat, Hourglass, Scale, Warehouse } from "lucide-react";
import { stockPath, stockTabs } from "../../../../shared/finStock";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Loaded } from "../centres/parts";
import { stockText } from "./parts";
import { Site } from "./Site";
import { Slow } from "./Slow";
import { Use } from "./Use";
import { Valuation } from "./Valuation";
const bodies = { "": Valuation, site: Site, use: Use, slow: Slow },
  paths = { "": "valuation", site: "at-site", use: "reconciliation", slow: "slow" },
  icons = { "": Warehouse, site: HardHat, use: Scale, slow: Hourglass };
export default function Stock({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = stockText(lang),
    tab = Object.hasOwn(bodies, route.q ?? "") ? (route.q ?? "") : "",
    // The days stay when the tab changes: they stand in the address.
    { from, to } = route.listParams ?? {},
    show = (q, days) => go(stockPath, "All", "", scope, { ...(q && { q }), ...(days.from && { from: days.from }), ...(days.to && { to: days.to }) }),
    query = { projectId: scope || "all", ...(to && tab !== "slow" && { day: to }), ...(from && tab === "use" && { from }) },
    page = useServerData(true, "fin/stock/" + paths[tab], "", query, "", true),
    Body = bodies[tab],
    day = (key, label, value) => (
      <label key={key}>
        {t(label)}
        <input type="date" value={value ?? ""} max={page.data?.today} onChange={(e) => e.target.value && show(tab, { from, to, [key]: e.target.value })} />
      </label>
    );
  return (
    <div className="accPage centrePage stockPage" data-tab={tab || "valuation"}>
      <PageHeader title={t("Stock in the books")} parent={t("Accounts")} t={t} glyph={<Boxes />} back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)} />
      <DeskTabs label={t("Stock in the books")}>
        {stockTabs.map(([q, label]) => {
          const Icon = icons[q];
          return (
            <button key={q} type="button" aria-pressed={tab === q} data-tab={paths[q]} onClick={() => show(q, { from, to })}>
              <Icon size={16} aria-hidden="true" />
              {t(label)}
            </button>
          );
        })}
      </DeskTabs>
      {tab !== "slow" && (
        <div className="stockDays">
          {tab === "use" && day("from", "First day", from ?? page.data?.from)}
          {day("to", tab === "use" ? "Last day" : "Stock on", to ?? page.data?.day)}
        </div>
      )}
      <Loaded key={tab} of={page} t={t}>
        {(d) => <Body {...{ d, scope, lang, t }} />}
      </Loaded>
    </div>
  );
}
