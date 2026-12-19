import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-devanagari/400.css";
import { PrintSettings } from "./PrintSettings";
export function CompanySettings({
  route,
  person,
  go,
  data,
  t,
  save,
  busy,
  language,
}) {
  const settings = data.company;
  const tab = route.tab || "company";
  return (
    <>
      <div className="chips">
        {Object.entries({
          print: "Print and reports",
          company: "Company",
          tax: "Tax and IDs",
          year: "Financial year",
        }).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() =>
              go(route.path, "All", "", route.project, { tab: key })
            }
          >
            {t(label)}
          </button>
        ))}
      </div>
      {tab === "print" ? (
        <PrintSettings
          {...{
            person,
            language,
            t,
            project: route.project,
            company: settings,
            projects: data.projects,
          }}
        />
      ) : tab === "year" ? (
        <div className="panel padBox">
          {data.rows.length ? (
            <>
              {data.rows.map((y) => (
                <p key={y.id}>
                  {data.projects.find((p) => p.code === y.project)?.name} ·{" "}
                  {y.title} · {t(y.label)}
                </p>
              ))}
              <button onClick={() => go("/admin/financial-years")}>
                {t("Financial Years")}
              </button>
            </>
          ) : (
            <p>{t("No financial years available")}</p>
          )}
        </div>
      ) : (
        <form
          key={tab + settings.version}
          className="panel padBox fields"
          onSubmit={(e) => {
            e.preventDefault();
            save("PATCH", {
              ...settings,
              ...Object.fromEntries(new FormData(e.currentTarget)),
              projectId: route.project || "all",
            });
          }}
        >
          {Object.entries(
            tab === "tax"
              ? { gstin: "GSTIN", pan: "PAN", cin: "CIN" }
              : {
                  name: "Legal name",
                  logo: "Logo initials",
                  address: "Head office address",
                  gstin: "GSTIN",
                  pan: "PAN",
                  cin: "CIN",
                },
          ).map(([key, label], i) => (
            <label key={key}>
              {t(label)}
              <input
                name={key}
                required={!i}
                readOnly={!data.canEdit}
                maxLength={key === "logo" ? 2 : 100}
                defaultValue={settings[key]}
              />
            </label>
          ))}
          {data.canEdit && (
            <button disabled={busy} className="primary">
              {t("Save changes")}
            </button>
          )}
        </form>
      )}
    </>
  );
}
