import { Box } from "lucide-react";
import { useState } from "react";
import { modelsPath } from "../../../shared/bim.js";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { FileField, modelBody, ModelFields, VersionFields } from "./ModelForm";
import { Failed, useSend, Waiting } from "./parts";
import { upload } from "./uploadManager";
const versionTitle = "Add a version";
// A phone reads the register. A model file is too large for it.
export const OfficeOnly = ({ t }) => (
  <p className="enggNote">{t("Add models and versions on an office computer.")}</p>
);
export function AddModel({ actor, scope, go, projects, t }) {
  const phone = usePhone(),
    [project, choose] = useState(
      projects.find((p) => p.code === scope)?.code ?? projects[0]?.code ?? "",
    ),
    [picked, pick] = useState([]),
    { busy, error, send } = useSend(),
    { data: d, error: failed } = useServerData(
      !!project && !phone,
      "bim/model-options",
      project,
    ),
    back = () => go(modelsPath, "All", "", scope);
  return (
    <div className="enggPage bimPage">
      <PageHeader title={t("Add a model")} t={t} glyph={<Box />} back={back} />
      {phone || !project ? (
        <OfficeOnly t={t} />
      ) : !d ? (
        <Waiting error={failed} t={t} />
      ) : (
        <form
          className="enggForm enggCard bimAdd"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              file = /** @type {File} */ (f.get("file")),
              body = { projectId: project, ...modelBody(e.currentTarget) };
            send(
              (key) => api("bim/models", { method: "POST", key, body }),
              (made) => {
                upload(made.id, { file, note: String(f.get("note")), drawings: picked });
                go(modelsPath, "All", made.id, project);
              },
            );
          }}
        >
          {projects.length > 1 && (
            <label>
              {t("Project")}
              <select
                value={project}
                onChange={(e) => {
                  pick([]);
                  choose(e.target.value);
                }}
              >
                {projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ModelFields key={project} {...{ d, t }} />
          <FileField t={t} />
          <VersionFields {...{ d, picked, pick, t }} />
          <Failed words={error} t={t} />
          <div className="enggActs">
            <button type="button" onClick={back}>
              {t("Close")}
            </button>
            <button className="primary" disabled={busy}>
              {t("Add and upload")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
export function AddVersion({ model, close, t }) {
  const [picked, pick] = useState([]),
    { data: d, error } = useServerData(true, "bim/model-options", model.projectId);
  return (
    <Overlay title={versionTitle} close={close} t={t}>
      {!d ? (
        <Waiting error={error} t={t} />
      ) : (
        <form
          className="enggForm"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            upload(model.id, {
              file: /** @type {File} */ (f.get("file")),
              note: String(f.get("note")),
              drawings: picked,
            });
            close();
          }}
        >
          <FileField t={t} />
          <VersionFields {...{ d, picked, pick, t }} />
          <div className="enggActs">
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
            <button className="primary">{t("Upload")}</button>
          </div>
        </form>
      )}
    </Overlay>
  );
}
