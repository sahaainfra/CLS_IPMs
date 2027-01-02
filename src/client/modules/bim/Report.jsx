// What the ERP read in the file of a version: one line on top, what the designer should
// send better, the parts with their quantities, and the list of the elements.
import { Boxes, ClipboardCopy, Info, ListChecks, MessageSquareWarning } from "lucide-react";
import { useState } from "react";
import { requirementLines, sizeText } from "../../../shared/bim.js";
import { figure, partWord, quantityUnits, sourceWords } from "../../../shared/bimParts.js";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { indianDay, Row, Waiting } from "./parts";
import { ElementDownloads, PartDownloads } from "./reports";
const number = (n) => n.toLocaleString("en-IN"),
  kinds = Object.keys(quantityUnits);
/** One line on top: "Ready. 417 elements, all with quantities, no steel in this model". */
function summaryOf(d, t) {
  const steel = d.steel.bars + d.steel.meshes;
  return [
    t("{n} elements", { n: number(d.elements) }),
    d.without
      ? t("{n} without a quantity", { n: number(d.without) })
      : d.worked
        ? t("{n} with a volume from the shape", { n: number(d.worked) })
        : t("all with quantities"),
    steel ? t("{n} steel parts", { n: number(steel) }) : t("no steel in this model"),
  ].join(", ");
}
/** What the designer is asked for, in plain words that can be sent as they stand. */
function wishesOf(d, t) {
  const open = (code) => d.marks.find((m) => m.code === code)?.state === "NOT_DONE",
    parts = (list) => list.map((x) => `${t(partWord(x.category))} ${number(x.count)}`).join(", ");
  return [
    open("SCHEMA") && t("Export the model file (.ifc) in the format IFC4 or IFC2X3"),
    d.stated < d.elements &&
      t("{n} of {all} elements have no quantity in the file. Please switch on the base quantities in the export.", {
        n: number(d.elements - d.stated),
        all: number(d.elements),
      }),
    d.onStorey < d.elements && t("{n} elements stand on no storey. Please put every element on its floor.", { n: number(d.elements - d.onStorey) }),
    d.strangeStoreys.length > 0 &&
      t("These floors have names that we do not use: {names}. Please take the names of our locations: {ours}.", {
        names: d.strangeStoreys.join(", "),
        ours: d.ourPlaces.join(", ") || "—",
      }),
    d.tagged < d.elements && t("{n} elements have no mark. Please fill the mark of every element.", { n: number(d.elements - d.tagged) }),
    d.described < d.elements &&
      t("{n} elements do not say their material and their size or thickness. Please fill them.", { n: number(d.elements - d.described) }),
    d.coded > 0 && d.coded < d.elements && t("{n} elements have no BOQ item code, the others have one.", { n: number(d.elements - d.coded) }),
    d.repeatedCount > 0 && t("{n} element numbers (GUID) stand on more than one element. Please export from the same model again.", { n: number(d.repeatedCount) }),
    d.before?.same === 0 && t("No element has the number (GUID) that it had in version {n}. Please export from the same model, not from a redrawn one.", { n: d.before.versionNo }),
    d.buildings.length > 1 && t("The file holds {n} buildings. Please send one file for each building.", { n: d.buildings.length }),
    d.leftOut.length > 0 && t("These parts could not be used: {names}.", { names: parts(d.leftOut) }),
  ].filter(Boolean);
}
function Wishes({ d, t }) {
  const [done, tell] = useState(""),
    lines = wishesOf(d, t);
  async function copy(words, key) {
    try {
      await navigator.clipboard.writeText(words);
      tell(key);
    } catch {
      tell("no");
    }
  }
  return (
    <section className="enggCard" data-part="designer">
      <DeskSection title={t("For the designer")} icon={MessageSquareWarning} count={lines.length}>
        {!lines.length && <p className="enggWords">{t("The file gives all that the ERP can use")}</p>}
        <ul className="bimWishes">
          {lines.map((words) => (
            <li key={words}>
              <span>{words}</span>
              <button type="button" onClick={() => copy(words, words)} aria-label={t("Copy for the designer") + ": " + words.slice(0, 60)}>
                <ClipboardCopy size={16} aria-hidden="true" />
                {t(done === words ? "Copied" : "Copy for the designer")}
              </button>
            </li>
          ))}
        </ul>
        {lines.length > 1 && (
          <div className="bimActions">
            <button
              type="button"
              onClick={() => copy([`${d.model}, ${t("Version {n}", { n: d.versionNo })}`, ...lines.map((l, i) => `${i + 1}. ${l}`)].join("\n"), "all")}
            >
              <ClipboardCopy size={16} aria-hidden="true" />
              {t(done === "all" ? "Copied" : "Copy all lines")}
            </button>
          </div>
        )}
        {done === "no" && (
          <p role="alert" className="enggWords bimError">
            {t("This device does not allow copying")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
// The quantities of a line that are there, each with its unit.
const Figures = ({ of }) =>
  kinds
    .filter((k) => of[k] !== null)
    .map((k) => (
      <span key={k} className="bimFigure">
        {figure(of[k])} {quantityUnits[k]}
      </span>
    ));
const Source = ({ source, t }) => source !== "MODEL" && <small className="bimFrom">{t(sourceWords[source])}</small>;
function Parts({ d, t, actor, pick }) {
  const floors = [...new Set(d.groups.map((x) => x.storey))],
    [shown, open] = useState([]);
  return (
    <section className="enggCard" data-part="parts">
      <DeskSection title={t("Parts and quantities")} icon={Boxes} count={d.totals.length}>
        {d.totals.map((x) => (
          <details
            key={x.category}
            className="bimPart"
            data-category={x.category}
            onToggle={(e) => {
              const now = e.currentTarget.open;
              open((list) => [...list.filter((c) => c !== x.category), ...(now ? [x.category] : [])]);
            }}
          >
            <summary>
              <b>{t(partWord(x.category))}</b>
              <small>{number(x.count)}</small>
              <span className="bimFigures">
                <Figures of={x} />
              </span>
            </summary>
            {shown.includes(x.category) && floors.flatMap((storey) =>
              d.groups
                .filter((y) => y.category === x.category && y.storey === storey)
                .map((y) => (
                  <button key={storey + y.source} type="button" className="workRow bimItem" onClick={() => pick({ storey: storey ?? "", category: x.category })}>
                    <span>
                      <b>{storey ?? t("No storey")}</b>
                      <small>{t("{n} elements", { n: number(y.count) })}</small>
                      <Source source={y.source} t={t} />
                    </span>
                    <span className="bimEnd">
                      <Figures of={y} />
                    </span>
                  </button>
                )),
            )}
          </details>
        ))}
        {!d.steel.bars && !d.steel.meshes && (
          <p className="enggWords bimSoft">{t("No steel in this model. The steel comes from the bar bending schedule.")}</p>
        )}
        {d.reasons.map((r) => (
          <p key={r.code} className="enggWords bimSoft">
            {t("{n} elements have no quantity", { n: number(r.count) })}: {t(r.words)}
          </p>
        ))}
        <PartDownloads {...{ actor, d, t }} />
      </DeskSection>
    </section>
  );
}
function Elements({ v, d, t, actor, query, ask, phone }) {
  const { data: x, error } = useServerData(true, `bim/versions/${v.id}/elements`, "", query, JSON.stringify(query), true),
    set = (part) => ask({ ...query, page: "1", ...part });
  return (
    <section className="enggCard" data-part="elements">
      <DeskSection title={t("Elements")} icon={ListChecks} count={x?.total}>
        <form
          className="bimFind"
          onSubmit={(e) => {
            e.preventDefault();
            set({ q: new FormData(e.currentTarget).get("q") });
          }}
        >
          <label>
            {t("Storey")}
            <select value={query.storey} onChange={(e) => set({ storey: e.target.value })}>
              <option value="">{t("All")}</option>
              {[...new Set(d.storeys)].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Part")}
            <select value={query.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">{t("All")}</option>
              {d.totals.map((c) => (
                <option key={c.category} value={c.category}>
                  {t(partWord(c.category))}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Mark or name")}
            <input name="q" type="search" maxLength={100} defaultValue={query.q} />
          </label>
          <button type="submit">{t("Search")}</button>
        </form>
        {!x ? (
          <Waiting error={error} t={t} />
        ) : (
          <>
            {!x.total && <p className="enggWords">{t("No element is found")}</p>}
            {phone ? (
              x.rows.map((e) => (
                <div key={e.id} className="bimItem bimElement" data-guid={e.guid}>
                  <span>
                    <b>{e.tag ?? t("No mark")}</b>
                    <small>{[e.name, e.storey, e.size, e.thicknessMm && e.thicknessMm + " mm", e.grade, e.material, e.code].filter(Boolean).join(" · ")}</small>
                    <Source source={e.source} t={t} />
                  </span>
                  <span className="bimEnd">
                    <Figures of={e} />
                  </span>
                </div>
              ))
            ) : (
              x.total > 0 && (
                <table className="bimTable bimElements">
                  <thead>
                    <tr>
                      <th>{t("Mark")}</th>
                      <th>{t("Storey")}</th>
                      <th>{t("Size")}</th>
                      <th>{t("Material")}</th>
                      <th className="num">{t("Quantity")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {x.rows.map((e) => (
                      <tr key={e.id} data-guid={e.guid}>
                        <td>
                          <b>{e.tag ?? t("No mark")}</b>
                          <small>{[e.name, e.typeName, e.code].filter(Boolean).join(" · ")}</small>
                        </td>
                        <td>{e.storey ?? "—"}</td>
                        <td>{[e.size, e.thicknessMm && e.thicknessMm + " mm"].filter(Boolean).join(" · ") || "—"}</td>
                        <td>{[e.material, e.grade].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="num">
                          <Figures of={e} />
                          <Source source={e.source} t={t} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}
            {x.total > 0 && (
              <p className="enggWords bimSum">
                <b>{t("Total")}</b> <Figures of={x.sums} />
              </p>
            )}
            {x.total > x.size && (
              <div className="bimActions">
                <button type="button" disabled={x.page === 1} onClick={() => ask({ ...query, page: String(x.page - 1) })}>
                  {t("Previous")}
                </button>
                <span>{t("Page {n} of {all}", { n: x.page, all: Math.ceil(x.total / x.size) })}</span>
                <button type="button" disabled={x.page * x.size >= x.total} onClick={() => ask({ ...query, page: String(x.page + 1) })}>
                  {t("Next")}
                </button>
              </div>
            )}
            {x.total > 0 && <ElementDownloads {...{ actor, v, d, query, t }} total={x.total} />}
          </>
        )}
      </DeskSection>
    </section>
  );
}
const markWords = { DONE: "Done", NOT_DONE: "Not done" };
function Reading({ d, t, dates, version }) {
  return (
    <section className="enggCard" data-part="reading">
      <DeskSection title={t("The reading of the file")} icon={Info} initial={false}>
        {d.marks.map((m) => (
          <Row key={m.code} label={t(requirementLines.find((l) => l.code === m.code).words)}>
            <span className="enggState" data-tone={m.state === "DONE" ? "good" : "bad"}>
              {t(markWords[m.state])}
            </span>
            {m.note && m.code !== "STOREYS" && <small>{m.note}</small>}
          </Row>
        ))}
        <Row label={t("Size of the file")}>{sizeText(version.size)}</Row>
        <Row label={t("Time of the reading")}>{t("{n} seconds", { n: (d.milliseconds / 1000).toFixed(2) })}</Row>
        <Row label={t("Most memory")}>{d.memoryMb ? d.memoryMb + " MB" : "—"}</Row>
        <Row label={t("Read on")}>{dates(indianDay(d.readAt))}</Row>
        <Row label={t("File for the 3D page")}>{t("Not made yet")}</Row>
      </DeskSection>
    </section>
  );
}
function Read({ v, t, dates, actor, phone }) {
  const [query, ask] = useState({ storey: "", category: "", q: "", page: "1" }),
    { data: d, error } = useServerData(true, `bim/versions/${v.id}/report`, "", undefined, v.id + v.state, true);
  if (!d) return <Waiting error={error} t={t} />;
  const state = { CHECK: "In check", READY: "Ready", RELEASED: "Released", SUPERSEDED: "Replaced" }[v.state];
  return (
    <>
      <p className="enggNote bimTop" role="status">
        <b>{t(state)}.</b> {summaryOf(d, t)}
      </p>
      <Wishes d={d} t={t} />
      <Parts
        {...{ d, t, actor }}
        pick={(x) => {
          ask({ ...query, q: "", page: "1", ...x });
          document.querySelector('[data-part="elements"]')?.scrollIntoView({ block: "start" });
        }}
      />
      <Elements key={query.q} {...{ v, d, t, actor, query, ask, phone }} />
      <Reading {...{ d, t, dates }} version={v} />
    </>
  );
}
/** While the file waits or is read. The page does not stop anybody. */
export const BeingRead = ({ t }) => (
  <p className="enggNote" role="status">
    {t("The model is being prepared. You can go on with other work.")}
  </p>
);
export function ReportTab({ model, v, choose, t, dates, actor, phone }) {
  if (!v) return <p className="enggNote">{t("No version yet. Add the model file (.ifc).")}</p>;
  return (
    <>
      {model.versions.length > 1 && (
        <label className="bimChoose">
          {t("Version")}
          <select value={v.id} onChange={(e) => choose(e.target.value)}>
            {model.versions.map((x) => (
              <option key={x.id} value={x.id}>
                {t("Version {n}", { n: x.no })}
              </option>
            ))}
          </select>
        </label>
      )}
      {v.job ? (
        <BeingRead t={t} />
      ) : v.read ? (
        <Read key={v.id} {...{ v, t, dates, actor, phone }} />
      ) : (
        <p className="enggNote" role="status">
          {v.state === "FAILED" ? t(v.reason) : t("The elements of this model are not read yet")}
        </p>
      )}
    </>
  );
}
