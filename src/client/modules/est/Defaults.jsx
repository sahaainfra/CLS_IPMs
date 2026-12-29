import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { useWrite, Pending } from "./common";
export function Defaults({ project, t }) {
  const [revision, set] = useState(0);
  const { data, error } = useServerData(
    project,
    "est/settings",
    project,
    undefined,
    String(revision),
  );
  const write = useWrite(t);
  if (!data || error)
    return <Pending t={t} error={error} reload={() => set(revision + 1)} />;
  return (
    <details className="panel padBox">
      <summary>{t("Company settings")}</summary>
      {data.profiles && (
        <p>
          {t("Percentages come from the released profile of overheads and profit.")}
        </p>
      )}
      {["est.addons.default", "est.margin.target", "est.unbalanced.band"]
        .filter((code) => !data.profiles || code !== "est.addons.default")
        .map(
        (code) => {
          const profile = code === "est.addons.default";
          const values = profile
            ? data[code] || {
                utilities: 0,
                overhead: 0,
                profit: 0,
                contingency: 0,
                insurance: 0,
                escalation: 0,
              }
            : { [code]: data[code] || 0 };
          return (
            <form
              className="stack priceLine"
              key={code}
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(
                  [...new FormData(e.currentTarget)].map(([k, v]) => [
                    k,
                    Math.round(Number(v) * 1000),
                  ]),
                );
                write.save(
                  "settings",
                  {
                    projectId: project,
                    code,
                    value: profile ? fields : fields[code],
                  },
                  () => set(revision + 1),
                  "PUT",
                );
              }}
            >
              <b>{t(code)}</b>
              <div className="priceFields">
                {Object.entries(values).map(([key, v]) => (
                  <label key={key}>
                    {t(key)} %
                    <input
                      required
                      name={key}
                      defaultValue={Number(v) / 1000}
                      type="number"
                      min="0"
                      max="100"
                      step="0.001"
                    />
                  </label>
                ))}
              </div>
              <button disabled={write.busy}>{t("Save")}</button>
            </form>
          );
        },
      )}
      <form
        className="stack priceLine"
        onSubmit={(e) => {
          e.preventDefault();
          write.save(
            "settings",
            {
              projectId: project,
              code: "est.gst.treatment",
              value: new FormData(e.currentTarget).get("treatment"),
            },
            () => set(revision + 1),
            "PUT",
          );
        }}
      >
        <label>
          {t("GST treatment")}
          <select
            name="treatment"
            defaultValue={data["est.gst.treatment"] || "CREDIT"}
          >
            <option value="CREDIT">{t("Input credit")}</option>
            <option value="LOAD">{t("Include in cost")}</option>
          </select>
        </label>
        <button disabled={write.busy}>{t("Save")}</button>
      </form>
      {write.error}
    </details>
  );
}
