import { DeskSection } from "../../platform/workdesk/DeskParts";
import { ListChecks as SectionListChecks } from "lucide-react";
import { displayError } from "../../../shared/words/serverWording.js";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { Reasons } from "./Approval";
import { grouped } from "./budgetSplit";
import { useState } from "react";
import { StepBar } from "../../platform/workdesk/StepBar";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { Table, Facts, Lines, pct } from "./Components";
import { currency as money } from "./home/homeConfig";
import { total, resourceGroup, wbsRef } from "./budgetSplit";
import { percent } from "./saleByWbs";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
export default function Generate({ ctx }) {
  const word = useWords();
  const { project: scope, go, write, t, actor } = ctx;
  const initial = useServerData(true, "bud/generate/preview", scope);
  const structure = useServerData(true, "bud/structure-options", scope);
  const [next, set] = useState(null),
    [rates, fill] = useState({}),
    [revise, start] = useState(false);
  const p = next || initial.data;
  if (!p)
    return (
      <Pending error={initial.error} t={t} retry={() => location.reload()} />
    );
  const exists = p.issues.find((x) => x.code === "EXISTS");
  const split = p.split,
    margin = p.salePaise - p.total + split.Reserve;
  const actions = p.issues.filter((x) => x !== exists);
  const body = { rates: Object.values(rates).filter((r) => r.rate > 0) };
  function rate(l, n) {
    fill((prev) => ({
      ...prev,
      [l.resource]: {
        type: l.category,
        description: l.resource,
        rate: Math.round(n * 100),
      },
    }));
  }
  return (
    <>
      <StepBar
        steps={[
          "Choose project",
          "Check sources",
          "Rates",
          "Preview",
          "Save draft",
        ]}
        current={actions.length ? 1 : p.unrated.length ? 2 : 3}
      />
      <section className="panel padBox">
        <div className="budHead">
          <h2>{word("Check sources")}</h2>
          {!actions.length && <strong className="above">{word("Ready")}</strong>}
        </div>
        <Facts
          values={{
            "Baseline pack":
              (p.pack || "Missing") +
              " · " +
              ((p.approved && todayIST(p.approved)) || ""),
            BOQ: (p.version || "Missing") + " · " + (p.type || ""),
            Estimate: p.estimate
              ? p.estimate + " v" + p.estimateRevision
              : "Missing",
            "WBS nodes": String(structure.data?.nodes.length ?? p.nodes),
            Mapped: p.mapped + " / " + p.count,
            "With norms": p.normCount + " / " + p.count,
          }}
        />
        {actions.map((a, i) => (
          <button
            key={i}
            onClick={() =>
              go(
                a.code === "PACK" ? "/proj/baseline-pack" : "/proj/boq-mapping",
                "All",
                "",
                scope,
              )
            }
          >
            {word("To fix ·")} {displayError(a, actor.language)}
          </button>
        ))}
      </section>
      <section className="panel padBox">
        <div className="budHead">
          <h2>{word("Rates")}</h2>
          {!p.unrated.length && <strong className="above">{word("Ready")}</strong>}
        </div>
        {!!p.unrated.length && (
          <>
            {p.unrated.map((l) => (
              <label key={l.resource}>
                {resourceGroup(l)} · {l.resource} / {l.unit} ·{" "}
                {
                  {
                    MATERIAL: "Item Master without GST",
                    LABOUR: "HR wage",
                    PLANT_CONCRETE: "Plant cost per m³",
                    EQUIPMENT: "Machine hire",
                  }[l.category]
                }
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  value={rates[l.resource]?.rate / 100 || ""}
                  onChange={(e) => rate(l, +e.target.value)}
                />
              </label>
            ))}
            {actor.permissions.includes("est.estimate.cost") &&
              p.estimateId && (
                <button
                  onClick={async () => {
                    const r = await api(
                      "est/estimates/" + p.estimateId + "/resources",
                      { project: scope },
                    );
                    for (const l of p.unrated) {
                      const found = r.rates.find((x) => x.label === l.resource);
                      if (found) rate(l, found.rate_paise / 100);
                    }
                  }}
                >
                  {word("Use the estimate's rate")}
                </button>
              )}
            <button onClick={() => write("generate/preview", body, set)}>
              {word("Preview")}
            </button>
          </>
        )}
      </section>
      <section className="panel padBox">
        <h2>{word("Estimate to budget")}</h2>
        <Table
          heads={["Cost", "Estimate", "Budget", "Difference", "Note"]}
          rows={p.fromEstimate.map((r) => [
            r.label,
            money(r.estimate),
            money(r.budget),
            <span
              className={
                Math.abs(r.difference) > r.estimate * 0.01 ? "missing" : ""
              }
            >
              {money(r.difference)}
            </span>,
            r.note,
          ])}
        />
      </section>
      <section className="panel padBox">
        <h2>{word("Preview")}</h2>
        {p.lines.length === 400 && (
          <p>{word("First 400 lines · totals include all lines")}</p>
        )}
        <Facts
          values={{
            ...split,
            "Budget total": p.total,
            "Baseline cost": p.baseline,
            Difference: p.total - p.baseline,
            Margin: money(margin) + " · " + pct(percent(margin, p.salePaise)),
            Target: pct(p.targetPct),
          }}
        />
        {Object.entries(
          grouped(p.lines, (l) => wbsRef(l).split(".").slice(0, 2).join(".")),
        ).map(([k, ls]) => (
          <details key={k}>
            <summary>
              {k} · {money(total(ls))}
            </summary>
            <Lines lines={ls} />
          </details>
        ))}
      </section>
      <DeskSection className="panel padBox" title={word("Quantities in this budget")} icon={SectionListChecks} initial={false}>
        {p.lines.map((l, i) => (
          <p key={i}>
            {l.resource} · {l.quantity_milli / 1000} {l.unit}
          </p>
        ))}
      </DeskSection>
      <div className="chips">
        {exists ? (
          <>
            <button
              className="primary"
              onClick={() => go("/bud/budget", "All", exists.id, scope)}
            >
              {displayError(exists, actor.language)}
            </button>
            {exists.canRevise &&
              actor.permissions.includes("bud.budget.amend") && (
                <button onClick={() => start(true)}>{word("Revise it")}</button>
              )}
          </>
        ) : (
          <button
            disabled={!!(actions.length || p.unrated.length)}
            onClick={() => write("generate", body, ctx.open)}
          >
            {word("Save draft")}
          </button>
        )}
      </div>
      {revise && (
        <form
          className="panel padBox fields"
          onSubmit={(e) => {
            e.preventDefault();
            write(
              "budgets/" + exists.id + "/amend",
              Object.fromEntries(new FormData(e.currentTarget)),
              ctx.open,
            );
          }}
        >
          <Reasons project={scope} />
          <label>
            {word("Reason")}
            <input name="reason" required />
          </label>
          <button>{word("Create revision")}</button>
        </form>
      )}
    </>
  );
}
