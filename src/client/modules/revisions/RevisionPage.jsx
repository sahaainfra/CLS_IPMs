import { FilePage } from "../files/FilePage";
import { prepareAttachment } from "../../platform/forms/capture";
import { uploadFile } from "../../platform/files/upload";
import { useState } from "react";
import { History, ArrowRightLeft } from "lucide-react";
import {
  RevisionHistory,
  RevisionCompare,
  StartRevisionSheet,
} from "../../platform/workdesk";
import { workflowPage } from "../workflow";
import { words } from "./labels";
import { revisionRequest, useRevisionRead, historyPath } from "./api";
export function RevisionPage({ actor, showFiles, project, language, go }) {
  const entityType = "TEST_REVISION",
    entityKey = project,
    t = words(language);
  const { data, error, reload } = useRevisionRead(
    historyPath(entityType, entityKey),
  );
  const [compare, show] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, fail] = useState(false);
  const [selected, pick] = useState(null);
  const pending = data?.find((r) => r.open);
  async function perform(action) {
    setBusy(true);
    fail(false);
    try {
      await revisionRequest(
        "demo-revisions/" +
          encodeURIComponent(project) +
          "/" +
          pending.id +
          "/" +
          action,
        {},
      );
      reload();
      show(false);
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  const props = { entityType, entityKey, language, revisions: data };
  if (selected)
    return (
      <FilePage
        actor={actor}
        project={project}
        revision={data?.find((r) => r.id === selected.id) ?? selected}
        back={() => pick(null)}
      />
    );
  return (
    <main className="revPage">
      <header className="heading">
        <div className="revTitle">
          <small>
            {project} · {t("estimate")}
          </small>
          <h1>{t("title")}</h1>
        </div>
        <div className="heading revTools">
          {data?.some((r) => r.inForce && r.canRevise) && !pending && (
            <StartRevisionSheet
              {...props}
              attachmentsEnabled={
                showFiles && actor.permissions.includes("core.file.attach")
              }
              onStart={async ({ reasonType, reason, attachment }, key) => {
                const prepared = attachment
                  ? await prepareAttachment(
                      attachment,
                      {
                        purpose: "OTHER",
                        entityType: "core_revisions",
                        projectId: project,
                      },
                      language,
                    )
                  : null;
                const revision = await revisionRequest(
                  "demo-revisions/" + encodeURIComponent(project),
                  { reasonType, reason },
                  key,
                );
                if (prepared) {
                  try {
                    await uploadFile(
                      actor,
                      {
                        ...prepared,
                        facts: {
                          ...prepared.facts,
                          entityId: String(revision.id),
                        },
                      },
                      "REVISION",
                      "",
                      key,
                    );
                  } catch (err) {
                    if (!err.status) {
                      reload();
                      fail(true);
                      return revision;
                    }
                  }
                  pick(revision);
                }
                return revision;
              }}
              onCreated={() => {
                show(false);
                reload();
              }}
            />
          )}
          {pending?.editable && (
            <>
              <button disabled={busy} onClick={() => perform("cancel")}>
                {t("cancelDraft")}
              </button>
              <button
                disabled={busy}
                className="primary"
                onClick={() => perform("submit")}
              >
                {t("send")}
              </button>
            </>
          )}
        </div>
      </header>
      {failed && <p role="alert">{t("failed")}</p>}
      {error ? (
        <button onClick={reload}>{t("retry")}</button>
      ) : !data ? (
        <p role="status">{t("loading")}</p>
      ) : (
        <>
          <nav className="revTabs">
            <button aria-pressed={!compare} onClick={() => show(false)}>
              <History size={16} />
              {t("history")}
            </button>
            <button
              disabled={data.length < 2}
              aria-pressed={compare}
              onClick={() => show(true)}
            >
              <ArrowRightLeft size={16} />
              {t("compare")}
            </button>
          </nav>
          {compare ? (
            <RevisionCompare {...props} />
          ) : (
            <RevisionHistory
              onFiles={showFiles ? pick : undefined}
              {...props}
              onProtocol={(r) =>
                go(workflowPage.path, "All", r.recordId, project, {
                  q: entityType,
                })
              }
            />
          )}
        </>
      )}
    </main>
  );
}
