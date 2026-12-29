import { ListChecks, Plus } from "lucide-react";
import { useState } from "react";
import { requirementStates } from "../../../shared/bim.js";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Failed, indianDay, useSend, Waiting } from "./parts";
import { SheetDownloads } from "./reports";
const tones = { DONE: "good", NOT_DONE: "bad" };
function LineForm({ line, projectId, close, done, t }) {
  const { busy, error, send } = useSend();
  return (
    <Overlay title={line.code ? "Change the line" : "Add a line"} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)),
            // A standard line that was not touched keeps its words, so that it
            // is still read in every language.
            words = !line.own && line.code && f.words === t(line.words) ? line.words : f.words;
          send(
            (key) =>
              api("bim/requirements", {
                method: "PUT",
                key,
                body: {
                  projectId,
                  lines: [{ ...f, words, code: line.code, version: line.version }],
                },
              }),
            done,
          );
        }}
      >
        <label>
          {t("Requirement")}
          <textarea
            name="words"
            rows={3}
            required
            maxLength={500}
            defaultValue={line.code && !line.own ? t(line.words) : line.words}
          />
        </label>
        <div className="bimPair">
          <label>
            {t("Clause of the contract")}
            <input name="clause" maxLength={80} defaultValue={line.clause ?? ""} />
          </label>
          <label>
            {t("Page")}
            <input name="page" maxLength={40} defaultValue={line.page ?? ""} />
          </label>
        </div>
        <label>
          {t("Status")}
          <select name="state" defaultValue={line.state}>
            {Object.entries(requirementStates).map(([key, word]) => (
              <option key={key} value={key}>
                {t(word)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Note")}
          <textarea name="note" rows={2} maxLength={500} defaultValue={line.note ?? ""} />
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
    </Overlay>
  );
}
export function Requirements({ actor, projectId, phone, t, dates }) {
  const [rev, bump] = useState(0),
    [editing, edit] = useState(null),
    { data: d, error } = useServerData(true, "bim/requirements", projectId, undefined, String(rev), true);
  if (!d) return <Waiting error={error} t={t} />;
  const mayEdit = d.canEdit && !phone;
  return (
    <>
      <section className="enggCard" data-sheet>
        <DeskSection
          title={t("Model requirements sheet")}
          icon={ListChecks}
          count={d.lines.length}
        >
          <p className="enggWords bimSoft">
            {t("What the designer must deliver, so that the ERP can use the model.")}
          </p>
          <ol className="bimLines">
            {d.lines.map((l) => (
              <li key={l.code} data-line={l.code}>
                <div>
                  <span>{l.own ? l.words : t(l.words)}</span>
                  <small>
                    {[
                      l.clause,
                      l.page && t("Page") + " " + l.page,
                      l.checkedVersion
                        ? t("Read from version {n}", { n: l.checkedVersion })
                        : l.checkedBy && l.checkedBy + ", " + dates(indianDay(l.checkedAt)),
                      l.note,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
                <span className="enggState" data-tone={tones[l.state]}>
                  {t(requirementStates[l.state])}
                </span>
                {mayEdit && (
                  <button
                    type="button"
                    aria-label={t("Change") + ": " + (l.own ? l.words : t(l.words))}
                    onClick={() => edit(l)}
                  >
                    {t("Change")}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {mayEdit && (
            <div className="bimActions">
              <button type="button" onClick={() => edit({ words: "", state: "OPEN" })}>
                <Plus size={16} aria-hidden="true" />
                {t("Add a line")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      <SheetDownloads {...{ actor, t }} sheet={d} />
      {editing && (
        <LineForm
          line={editing}
          projectId={projectId}
          t={t}
          close={() => edit(null)}
          done={() => {
            edit(null);
            bump((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
