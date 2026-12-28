import { storesPath } from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
// A project starts with a store. Until it has one, its pages say so, and offer
// it to the person who may add it.
export function NoStore({ scope, go, hasPath, t }) {
  const { data } = useServerData(
    true,
    "inv/stores",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return null;
  const missing = data.projects.filter(
    (p) =>
      (!scope || scope === "all" || p.code === scope) &&
      !data.rows.some((r) => r.project === p.code),
  );
  return missing.map((p) => {
    const may = data.editable.some((x) => x.project === p.code);
    return (
      <section key={p.code} className="panel padBox storesBand storesNone">
        <b>{t("No store in this project yet")}</b>
        <span>{p.name}</span>
        {may ? (
          hasPath(storesPath) && (
            <span>
              <button
                type="button"
                className="primary"
                onClick={() => go(storesPath, "All", "", p.code, { q: "new" })}
              >
                {t("Add a store")}
              </button>
            </span>
          )
        ) : (
          <small>
            {t("Who can add one")}:{" "}
            {data.setUpBy.join(", ") || t("the Storekeeper of the project")}
          </small>
        )}
      </section>
    );
  });
}
