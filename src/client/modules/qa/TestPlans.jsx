// The test plans of a project. A plan that nobody confirmed is an example: the
// Quality Manager checks its figures and puts it in force, with a reason.
import { useState } from "react";
import { ClipboardList } from "lucide-react";
import {
  cubeMaterial,
  examplePlans,
  frequencies,
  testPlaces,
} from "../../../shared/qaTests";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { EntryForm, milli, whole } from "./testParts";
import { Reason } from "./testForms";
export const materialWord = (m, t) =>
  t(m === cubeMaterial ? "Concrete cubes" : m === "SERVICES" ? "Services to be covered" : (examplePlans.find((p) => p.material === m)?.title ?? m));
export const often = (l, unit, t) =>
  [
    t(frequencies[l.frequency]),
    l.everyMilli && `${(l.everyMilli / 1000).toLocaleString("en-IN")} ${unit ?? ""}`.trim(),
    l.everyDays && `${l.everyDays} ${t("days")}`,
  ]
    .filter(Boolean)
    .join(" · ");
const shown = (v) => (v === null || v === undefined ? "" : v / 1000);
function LineFields({ l, unit, t }) {
  const n = (k) => l.key + "." + k;
  return (
    <details className="qaLine">
      <summary>
        <b>{t(l.title)}</b>
        <small>
          {l.on ? often(l, unit, t) : t("Off")}
          {l.locked && " · " + t("Locked")}
        </small>
      </summary>
      <div className="qaLineBody">
        <label className="qaCheck">
          <input type="checkbox" name={n("on")} defaultChecked={l.on} disabled={l.locked} />
          {t("This test is done")}
        </label>
        <label>
          {t("How often")}
          <select name={n("frequency")} defaultValue={l.frequency}>
            {Object.entries(frequencies).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <div className="sitePair">
          <label>
            {t("One for each")} {unit ?? ""}
            <input name={n("everyMilli")} type="number" min="0" step="0.001" inputMode="decimal" defaultValue={shown(l.everyMilli)} />
          </label>
          <label>
            {t("Or after days")}
            <input name={n("everyDays")} type="number" min="0" max="366" inputMode="numeric" defaultValue={l.everyDays ?? ""} />
          </label>
        </div>
        <div className="sitePair">
          <label>
            {t("Where")}
            <select name={n("place")} defaultValue={l.place}>
              {Object.entries(testPlaces).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Result due after days")}
            <input name={n("dueDays")} type="number" min="0" max="180" required inputMode="numeric" defaultValue={l.dueDays} />
          </label>
        </div>
        {l.values.map((v) => (
          <fieldset key={v.key} className="qaLimit">
            <legend>
              {t(v.label)}, {v.unit}
            </legend>
            <label>
              {t("At least")}
              <input name={n("least." + v.key)} type="number" step="0.001" inputMode="decimal" defaultValue={shown(v.least)} />
            </label>
            <label>
              {t("At most")}
              <input name={n("most." + v.key)} type="number" step="0.001" inputMode="decimal" defaultValue={shown(v.most)} />
            </label>
          </fieldset>
        ))}
        <label className="qaCheck">
          <input type="checkbox" name={n("later")} defaultChecked={l.later} />
          {t("The lot may be accepted before this result")}
        </label>
        <label className="qaCheck">
          <input type="checkbox" name={n("contract")} defaultChecked={l.contract} />
          {t("The contract asks for it, also without the hold")}
        </label>
      </div>
    </details>
  );
}
function PlanForm({ data, p, ...props }) {
  const { t } = props,
    [items, setItems] = useState(p.itemIds),
    [q, find] = useState(""),
    found = useServerData(true, "qa/test-plans/items", "", { projectId: data.projectId, q }).data?.items ?? [];
  return (
    <EntryForm
      {...props}
      wide
      title={t("Test plan")}
      press="Put in force"
      save={(v, send) =>
        send(
          "qa/test-plans",
          {
            projectId: data.projectId,
            material: p.material,
            version: p.version,
            title: p.title,
            unit: p.unit,
            categoryCode: v.categoryCode || null,
            itemIds: items,
            certificate: v.certificate || null,
            certificateAccepts: v.certificateAccepts === "on",
            windowDays: whole(v.windowDays),
            reason: v.reason,
            lines: p.lines.map((l) => ({
              ...l,
              on: l.locked || v[l.key + ".on"] === "on",
              frequency: v[l.key + ".frequency"],
              everyMilli: milli(v[l.key + ".everyMilli"]) || null,
              everyDays: whole(v[l.key + ".everyDays"]) || null,
              place: v[l.key + ".place"],
              dueDays: whole(v[l.key + ".dueDays"]),
              later: v[l.key + ".later"] === "on",
              contract: v[l.key + ".contract"] === "on",
              values: l.values.map((x) => ({
                ...x,
                least: milli(v[`${l.key}.least.${x.key}`]),
                most: milli(v[`${l.key}.most.${x.key}`]),
              })),
            })),
          },
          { method: "PUT" },
        )
      }
    >
      <p>
        <b>{t(p.title)}</b> · {data.projectId}
      </p>
      {p.example && <p className="siteWarn">{t("Every figure here is an example. Check it before the plan is in force.")}</p>}
      <label>
        {t("Category of the item master")}
        <select name="categoryCode" defaultValue={p.categoryCode ?? ""}>
          <option value="">{t("Only the items below")}</option>
          {data.categories.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Items")} {items.length > 0 && items.length}
        <input type="search" value={q} onChange={(e) => find(e.target.value)} placeholder={t("Search items")} />
      </label>
      {(q || items.length > 0) && (
        <ul className="siteFound qaItems">
          {found
            .filter((i) => q || items.includes(i.id))
            .map((i) => (
              <li key={i.id}>
                <label className="qaCheck">
                  <input
                    type="checkbox"
                    checked={items.includes(i.id)}
                    onChange={() => setItems(items.includes(i.id) ? items.filter((x) => x !== i.id) : [...items, i.id])}
                  />
                  {i.name}
                </label>
              </li>
            ))}
        </ul>
      )}
      <div className="sitePair">
        <label>
          {t("Certificate of the lot")}
          <input name="certificate" maxLength={80} defaultValue={p.certificate ?? ""} />
        </label>
        <label>
          {t("Missed after days")}
          <input name="windowDays" type="number" min="1" max="90" required inputMode="numeric" defaultValue={p.windowDays} />
        </label>
      </div>
      <label className="qaCheck">
        <input type="checkbox" name="certificateAccepts" defaultChecked={p.certificateAccepts} />
        {t("The certificate alone may accept a lot, with a reason")}
      </label>
      {p.lines.map((l) => (
        <LineFields key={l.key} l={l} unit={p.unit} t={t} />
      ))}
      <Reason t={t} />
    </EntryForm>
  );
}
function CubesForm({ data, ...props }) {
  const { t } = props,
    c = data.cubes;
  return (
    <EntryForm
      {...props}
      title={t("Concrete cubes")}
      press="Put in force"
      save={(v, send) =>
        send(
          "qa/test-plans",
          {
            projectId: data.projectId,
            material: cubeMaterial,
            version: c.version,
            marginMilli: milli(v.margin),
            dropMilli: milli(v.drop),
            group: whole(v.group),
            windowDays: whole(v.windowDays),
            ages: c.ages,
            reason: v.reason,
          },
          { method: "PUT" },
        )
      }
    >
      {c.example && <p className="siteWarn">{t("Every figure here is an example. Check it before the plan is in force.")}</p>}
      <div className="sitePair">
        <label>
          {t("One set below fck at most, MPa")}
          <input name="drop" type="number" min="0" max="20" step="0.001" required defaultValue={shown(c.dropMilli)} />
        </label>
        <label>
          {t("Average above fck at least, MPa")}
          <input name="margin" type="number" min="0" max="20" step="0.001" required defaultValue={shown(c.marginMilli)} />
        </label>
      </div>
      <div className="sitePair">
        <label>
          {t("Sets in an average")}
          <input name="group" type="number" min="1" max="10" required defaultValue={c.group} />
        </label>
        <label>
          {t("Missed after days")}
          <input name="windowDays" type="number" min="1" max="90" required defaultValue={c.windowDays} />
        </label>
      </div>
      <Reason t={t} />
    </EntryForm>
  );
}
const Mark = ({ example, t }) => (
  <span className="siteState" data-tone={example ? undefined : "good"}>
    {t(example ? "Example" : "In force")}
  </span>
);
export function TestPlans({ projects, project, version, refresh, t }) {
  const [own, choose] = useState(""),
    code = own || (project !== "all" ? project : projects[0]?.code),
    [doing, act] = useState(null),
    { data } = useServerData(!!code, "qa/test-plans", "", { projectId: code }, String(version), true);
  if (!data) return null;
  const close = () => act(null),
    done = () => {
      close();
      refresh();
    },
    stamp = (p) =>
      p.example
        ? t(
            p.material === cubeMaterial
              ? "These figures count until the Quality Manager confirms them."
              : "Not in force. The figures are to confirm.",
          )
        : [p.by, fullDate(p.on), p.reason].filter(Boolean).join(" · ");
  return (
    <section className="siteCard" data-plans={code}>
      <DeskSection title={t("Test plans")} icon={ClipboardList} summary={code} initial={false}>
        <p className="siteNote">
          {t("A plan makes lots and tests from the day the Quality Manager puts it in force.")}
        </p>
        {project === "all" && projects.length > 1 && (
          <label className="qaChoose">
            {t("Project")}
            <select value={code} onChange={(e) => choose(e.target.value)}>
              {projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <ul className="siteLevels">
          {[
            ...data.plans,
            { material: cubeMaterial, title: "Concrete cubes", lines: [], ...data.cubes },
          ].map((p) => (
            <li key={p.material} data-plan={p.material}>
              <span>
                <b>{t(p.title)}</b>
                <small>{stamp(p)}</small>
                {p.material === cubeMaterial && (
                  <small>
                    {[
                      `${t("One set below fck at most, MPa")}: ${shown(p.dropMilli)}`,
                      `${t("Average above fck at least, MPa")}: ${shown(p.marginMilli)}`,
                      `${t("Sets in an average")}: ${p.group}`,
                      `${t("Missed after days")}: ${p.windowDays}`,
                    ].join(" · ")}
                  </small>
                )}
                {p.lines
                  .filter((l) => l.on)
                  .map((l) => (
                    <small key={l.key}>
                      {t(l.title)} · {l.standard} · {often(l, p.unit, t)}
                    </small>
                  ))}
              </span>
              <Mark example={p.example} t={t} />
              {data.canEdit && (
                <button type="button" aria-label={t(p.example ? "Put in force" : "Change") + ": " + t(p.title)} onClick={() => act(p)}>
                  {t(p.example ? "Put in force" : "Change")}
                </button>
              )}
            </li>
          ))}
        </ul>
      </DeskSection>
      {doing &&
        (doing.material === cubeMaterial ? (
          <CubesForm {...{ data, t, close, done }} />
        ) : (
          <PlanForm {...{ data, t, close, done }} p={doing} />
        ))}
    </section>
  );
}
