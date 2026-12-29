import { useState } from "react";
import { disciplines, modelStates } from "../../../shared/bim.js";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { Failed, useSend, Waiting } from "./parts";
const editTitle = "Change the model";
// The number of a drawing and its revision stay as they stand on the sheet.
export const revisionOf = (x) => x.number + " Rev " + x.revision;
// What the register keeps of a model. The same fields make one and change one.
export function ModelFields({ d, model = null, t }) {
  return (
    <>
      <label>
        {t("Model name")}
        <input name="title" required maxLength={120} defaultValue={model?.title ?? ""} />
      </label>
      <div className="bimPair">
        <label>
          {t("Building or area")}
          <input
            name="building"
            required
            maxLength={80}
            list="bimBuildings"
            autoComplete="off"
            defaultValue={model?.building ?? ""}
          />
          <datalist id="bimBuildings">
            {d.buildings.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </label>
        <label>
          {t("Location")}
          <select name="siteId" defaultValue={model?.siteId ?? d.sites[0]?.id ?? ""}>
            <option value="">—</option>
            {d.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Discipline")}
          <select name="discipline" required defaultValue={model?.discipline ?? ""}>
            <option value="" disabled>
              {t("Choose")}
            </option>
            {Object.entries(disciplines).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Author firm")}
          <select name="authorId" defaultValue={model?.authorId ?? ""}>
            <option value="">—</option>
            {d.firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("Level of detail that the contract asks for")}
        <input name="lod" maxLength={40} defaultValue={model?.lod ?? ""} />
      </label>
    </>
  );
}
export const modelBody = (form) => {
  const f = Object.fromEntries(new FormData(form));
  return {
    title: f.title,
    building: f.building,
    siteId: f.siteId || null,
    discipline: f.discipline,
    authorId: f.authorId || null,
    lod: f.lod,
  };
};
// The note and the drawing revisions of a version.
export function VersionFields({ d, picked, pick, t }) {
  return (
    <>
      <label>
        {t("What is new in this version")}
        <textarea name="note" rows={2} maxLength={500} />
      </label>
      {d.drawings.length > 0 && (
        <label>
          {t("Drawings that it was drawn from")}
          <select
            value=""
            onChange={(e) => pick([...picked, e.target.value])}
          >
            <option value="">{t("Choose")}</option>
            {d.drawings
              .filter((x) => !picked.includes(x.id))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {revisionOf(x)} · {x.title}
                </option>
              ))}
          </select>
        </label>
      )}
      {picked.length > 0 && (
        <ul className="bimPicked">
          {picked.map((id) => {
            const x = d.drawings.find((y) => y.id === id);
            return (
              <li key={id}>
                <span>
                  {revisionOf(x)}
                </span>
                <button
                  type="button"
                  aria-label={t("Remove") + ": " + x.number}
                  onClick={() => pick(picked.filter((y) => y !== id))}
                >
                  {t("Remove")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
export const FileField = ({ t }) => (
  <label>
    {t("Model file (.ifc)")}
    <input name="file" type="file" accept=".ifc" required />
  </label>
);
export function EditModel({ model, close, done, t }) {
  const { busy, error, send } = useSend(),
    [state, choose] = useState(model.state),
    { data: d, error: failed } = useServerData(true, "bim/model-options", model.projectId);
  return (
    <Overlay title={editTitle} close={close} t={t}>
      {!d ? (
        <Waiting error={failed} t={t} />
      ) : (
        <form
          className="enggForm"
          onSubmit={(e) => {
            e.preventDefault();
            const body = { ...modelBody(e.currentTarget), state, version: model.version };
            send(
              (key) => api("bim/models/" + model.id, { method: "PUT", key, body }),
              done,
            );
          }}
        >
          <ModelFields {...{ d, model, t }} />
          <label>
            {t("Status")}
            <select value={state} onChange={(e) => choose(e.target.value)}>
              {Object.entries(modelStates).map(([key, word]) => (
                <option key={key} value={key}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
          <Failed words={error} t={t} />
          <div className="enggActs">
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
            <button className="primary" disabled={busy}>
              {t("Save")}
            </button>
          </div>
        </form>
      )}
    </Overlay>
  );
}
