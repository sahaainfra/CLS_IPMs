import { Box, Plus, Search, Settings } from "lucide-react";
import {
  disciplines,
  modelsPath,
  modelStates,
  settingsPath,
  sizeText,
} from "../../../shared/bim.js";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { AddModel, OfficeOnly } from "./AddModel";
import { ModelRecord } from "./ModelRecord";
import { indianDay, State, useWords, Waiting } from "./parts";
import { ModelDownloads } from "./reports";
import { isRunning, useUploads } from "./uploadManager";
export default function Models(props) {
  const { id } = props.route;
  return id === "new" ? (
    <NewModel {...props} />
  ) : id ? (
    <ModelRecord key={id} {...props} />
  ) : (
    <Register {...props} />
  );
}
// Only the projects where this person may add a model are offered.
function NewModel({ actor, scope, go }) {
  const { t } = useWords(actor),
    { data: d, error } = useServerData(true, "bim/models", scope || "all", { size: "1" });
  return d ? (
    <AddModel
      {...{ actor, scope, go, t }}
      projects={d.projects.filter((p) => d.canAdd.includes(p.code))}
    />
  ) : (
    <Waiting error={error} t={t} />
  );
}
function Register({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    uploads = useUploads(),
    { search = "", page = "1", category = "" } = route.listParams,
    state = route.listParams.status === "RETIRED" ? "RETIRED" : "ACTIVE",
    query = {
      state,
      ...(Object.hasOwn(disciplines, category) && { discipline: category }),
      ...(search && { q: search }),
    },
    { data: d, error } = useServerData(
      true,
      "bim/models",
      scope || "all",
      { ...query, page },
      "",
      true,
    ),
    show = (more, project = scope) =>
      go(
        modelsPath,
        "All",
        "",
        project,
        Object.fromEntries(
          Object.entries({
            search,
            category,
            status: state === "RETIRED" ? state : "",
            ...more,
          }).filter(([, v]) => v),
        ),
      ),
    open = (r) => go(modelsPath, "All", r.id, r.projectId);
  const versionOf = (r) => {
      const u = uploads[r.id];
      return isRunning(u) ? (
        <span className="enggState">
          {t("Uploading")} {t("{n} %", { n: u.percent })}
        </span>
      ) : (
        <State state={r.state} sent={r.sent} t={t} />
      );
    },
    many = !!d && d.projects.length > 1,
    projectName = (code) => d.projects.find((p) => p.code === code)?.name;
  return (
    <div className="enggPage bimPage">
      <PageHeader
        title={t("BIM models")}
        t={t}
        glyph={<Box />}
        back={() => go("/home", "All", "", scope)}
        primary={
          d?.canAdd.length > 0 && !phone ? (
            <button
              type="button"
              className="deskAction"
              onClick={() => go(modelsPath, "All", "new", scope)}
            >
              <Plus size={16} aria-hidden="true" />
              {t("Add a model")}
            </button>
          ) : null
        }
        more={
          d?.canSettings ? (
            <button type="button" onClick={() => go(settingsPath, "All", "", scope)}>
              <Settings size={16} aria-hidden="true" />
              {t("BIM settings")}
            </button>
          ) : null
        }
      />
      {!d ? (
        <Waiting error={error} t={t} />
      ) : !d.projects.length ? (
        <p className="enggNote" role="status">
          {t("This project does not use BIM. The IT Administrator switches it on in BIM settings.")}
        </p>
      ) : (
        <>
          <DeskTabs label={t("Status")}>
            {Object.entries(modelStates).map(([key, word]) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === state}
                onClick={() => show({ status: key === "RETIRED" ? key : "", page: "" })}
              >
                {t(word)}
              </button>
            ))}
          </DeskTabs>
          <div className="bimTools">
            <form
              key={search}
              className="bimSearch"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                show({
                  search: String(new FormData(e.currentTarget).get("term")).trim(),
                  page: "",
                });
              }}
            >
              <input
                name="term"
                type="search"
                maxLength={100}
                defaultValue={search}
                placeholder={t("Model or building")}
                aria-label={t("Model or building")}
              />
              <button aria-label={t("Search")}>
                <Search size={18} />
              </button>
            </form>
            <select
              aria-label={t("Discipline")}
              value={query.discipline ?? ""}
              onChange={(e) => show({ category: e.target.value, page: "" })}
            >
              <option value="">{t("All disciplines")}</option>
              {Object.entries(disciplines).map(([key, label]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </select>
          </div>
          {phone && d.canAdd.length > 0 && <OfficeOnly t={t} />}
          <section className="enggCard bimList">
            {!d.rows.length ? (
              <p className="enggWords" role="status">
                {t("No models here")}
              </p>
            ) : phone ? (
              d.rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="workRow bimItem"
                  onClick={() => open(r)}
                >
                  <span>
                    <b>{r.title}</b>
                    <small>
                      {[
                        r.building,
                        t(disciplines[r.discipline]),
                        r.size && sizeText(r.size),
                        many && projectName(r.projectId),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {r.sentBy && (
                      <small>
                        {r.sentBy} · {dates(indianDay(r.sentAt))}
                      </small>
                    )}
                  </span>
                  <span className="bimEnd">
                    {versionOf(r)}
                    {r.versionNo && (
                      <small>{t("Version {n}", { n: r.versionNo })}</small>
                    )}
                  </span>
                </button>
              ))
            ) : (
              <table className="bimTable">
                <thead>
                  <tr>
                    <th>{t("Model")}</th>
                    <th>{t("Discipline")}</th>
                    <th className="num">{t("Version")}</th>
                    <th>{t("Status")}</th>
                    <th className="num">{t("Size")}</th>
                    <th>{t("Sent by")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id} className="workRow" onClick={() => open(r)}>
                      <td>
                        <button
                          type="button"
                          className="bimOpen"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(r);
                          }}
                        >
                          {r.title}
                        </button>
                        <small>
                          {[r.building, r.author, many && projectName(r.projectId)]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </td>
                      <td>{t(disciplines[r.discipline])}</td>
                      <td className="num">{r.versionNo ?? "—"}</td>
                      <td>
                        {versionOf(r)}
                        {r.releasedNo && r.releasedNo !== r.versionNo && (
                          <small>
                            {t("Version {n} is released", { n: r.releasedNo })}
                          </small>
                        )}
                      </td>
                      <td className="num">{r.size ? sizeText(r.size) : "—"}</td>
                      <td>
                        {r.sentBy ?? "—"}
                        {r.sentAt && <small>{dates(indianDay(r.sentAt))}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {d.total > d.size && (
            <div className="enggActs bimTurn">
              <button
                type="button"
                disabled={d.page === 1}
                onClick={() => show({ page: String(d.page - 1) })}
              >
                {t("Previous")}
              </button>
              <button
                type="button"
                disabled={d.page * d.size >= d.total}
                onClick={() => show({ page: String(d.page + 1) })}
              >
                {t("Next")}
              </button>
            </div>
          )}
          {d.total > 0 && <ModelDownloads {...{ actor, scope, query, t }} />}
        </>
      )}
    </div>
  );
}
