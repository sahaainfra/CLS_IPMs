// The scaffolds of a site with their tag: green until its day, or red with the reason.
import { useEffect, useState } from "react";
import { Construction, Plus } from "lucide-react";
import { inspectionsPath, scaffoldKinds, scaffoldsPath } from "../../../shared/hseChecks";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm } from "../qa/testParts";
import { shortDay, SiteQueue } from "../site/deskParts";
import { sitesPath, TagWord, useCheckForm } from "./checkParts";
import { indiaDay, useSite, Wait } from "./workerParts";
import { hseText } from "./words";
export default function Scaffolds({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [search, find] = useState(""),
    [colour, narrow] = useState(""),
    [doing, act] = useState(null),
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(!!project, "hse/scaffolds", "", { projectId: project }, String(version), true),
    mine = useCheckForm(actor, "hse/inspections/form", project, !!data?.can.edit, version),
    type = mine.form?.schedules.find((x) => x.subject === "SCAFFOLD"),
    words = search.trim().toLowerCase(),
    rows = (data?.rows ?? []).filter((x) => !x.removed && (!colour || (colour === "GREEN") === x.green) && [x.tag, x.location, x.kind].join(" ").toLowerCase().includes(words)),
    add = data?.can.edit && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act("new")}>
        <Plus size={16} aria-hidden="true" />
        {t("Add scaffold")}
      </button>
    ),
    close = () => act(null),
    done = () => {
      close();
      refresh();
    },
    buttons = (x) => (
      <>
        <button type="button" disabled={!type} onClick={() => go(inspectionsPath, "All", "", project, { q: type.code + "~" + encodeURIComponent(x.id) })}>
          {t("Inspect")}
        </button>
        <button type="button" onClick={() => act(x)}>
          {t("Taken down")}
        </button>
      </>
    );
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  return (
    <div className="sitePage hseChecks" data-path={scaffoldsPath} data-opened={route.id}>
      <PageHeader
        title={t("Scaffolds")}
        parent={t("Safety")}
        glyph={<Construction />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={site.select}
        primary={phone ? null : add || null}
      />
      <SiteQueue actor={actor} project={project} />
      <div className="siteScroll hseStack">
        <Toolbar
          t={t}
          filterSheet
          active={!!colour}
          filters={
            <div className="siteForm">
              <label>
                {t("Colour of the tag")}
                <select value={colour} onChange={(e) => narrow(e.target.value)}>
                  <option value="">{t("All")}</option>
                  <option value="GREEN">{t("Green")}</option>
                  <option value="RED">{t("Red")}</option>
                </select>
              </label>
            </div>
          }
          search={
            <input type="search" placeholder={t("Search scaffolds")} aria-label={t("Search scaffolds")} value={search} onChange={(e) => find(e.target.value)} />
          }
        />
        {!data ? (
          <Wait error={error ?? site.error} t={t} />
        ) : (
          <section className="siteCard siteTable" data-total={rows.length}>
            {!rows.length ? (
              <p className="siteNote" role="status">
                {t("No scaffold here")}
              </p>
            ) : phone ? (
              <ul className="siteRows">
                {rows.map((x) => (
                  <li key={x.id} className="checkItem" data-scaffold={x.tag}>
                    <div className="hseRow">
                      <span>
                        <b>{x.tag}</b>
                        <small>{[x.location, t(x.kind), x.loadClass].filter(Boolean).join(" · ")}</small>
                        {x.why && <small>{t(x.why)}</small>}
                      </span>
                      <TagWord x={x} t={t} />
                    </div>
                    {data.can.edit && <div className="siteButtons">{buttons(x)}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <table>
                <thead>
                  <tr>
                    {["Tag", "Place", "Kind", "Last inspection", "Colour of the tag"].map((h) => (
                      <th key={h}>{t(h)}</th>
                    ))}
                    {data.can.edit && <th>{t("Change")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.id} data-scaffold={x.tag}>
                      <th scope="row">{x.tag}</th>
                      <td>{x.location}</td>
                      <td>
                        {t(x.kind)}
                        <small>{[x.loadClass, x.erectedBy].filter(Boolean).join(" · ")}</small>
                      </td>
                      <td>{x.inspectedAt ? shortDay(indiaDay(x.inspectedAt)) : "—"}</td>
                      <td>
                        <TagWord x={x} t={t} />
                        {x.why && <small>{t(x.why)}</small>}
                      </td>
                      {data.can.edit && <td className="siteButtons">{buttons(x)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {doing === "new" && (
        <EntryForm
          {...{ close, done, t }}
          title={t("Add scaffold")}
          save={(v, send) => send("hse/scaffolds", { projectId: project, tag: v.tag, location: v.location, kind: v.kind, loadClass: v.loadClass || null, erectedBy: v.erectedBy || null })}
        >
          <label>
            {t("Tag")}
            <input name="tag" required maxLength={30} autoCapitalize="characters" />
          </label>
          <label>
            {t("Place")}
            <input name="location" required maxLength={200} />
          </label>
          <label>
            {t("Kind")}
            <select name="kind">
              {Object.values(scaffoldKinds).map((word) => (
                <option key={word} value={word}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
          <p className="siteNote">{t("Where the contract asks for steel double scaffolding, choose no other kind.")}</p>
          <div className="sitePair">
            <label>
              {t("Load class")}
              <input name="loadClass" maxLength={40} />
            </label>
            <label>
              {t("Erected by")}
              <input name="erectedBy" maxLength={200} />
            </label>
          </div>
        </EntryForm>
      )}
      {doing && doing !== "new" && (
        <EntryForm {...{ close, done, t }} title={t("Taken down") + " · " + doing.tag} press="Taken down" save={(_, send) => send(`hse/scaffolds/${doing.id}/remove`, {})}>
          <p>{doing.location}</p>
          <p className="siteNote">{t("It leaves the list, and no permit can name it any more.")}</p>
        </EntryForm>
      )}
    </div>
  );
}
