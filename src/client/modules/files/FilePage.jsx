import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import {
  RecordFiles,
  RecordHistory,
  SitePhotos,
} from "../../platform/workdesk";
import { words } from "./labels";
export function FilePage({
  actor,
  project,
  go = undefined,
  revision = null,
  back = undefined,
}) {
  const language = actor.language,
    t = words(language),
    [tab, select] = useState("files");
  const props = {
    actor,
    language,
    projectId: project,
    entityType: revision ? "core_revisions" : "core_projects",
    entityId: String(revision?.id ?? project),
  };
  return (
    <main className="revPage proofPage">
      <PageHeader
        t={t}
        title={t("files")}
        status={project + (revision ? " · Rev " + revision.revNo : "")}
        back={back || (() => go("/work"))}
        icon={back && <button onClick={back}>{t("close")}</button>}
      />
      <DeskTabs navigation className="revTabs">
        {[
          "files",
          ...(revision ? [] : ["photos"]),
          ...(actor.permissions.includes("core.audit.view") ? ["history"] : []),
        ].map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => select(k)}>
            {t(k)}
          </button>
        ))}
      </DeskTabs>
      {tab === "history" ? (
        <RecordHistory {...props} />
      ) : tab === "photos" ? (
        <SitePhotos {...props} />
      ) : (
        <RecordFiles
          {...props}
          canAttach={
            !revision ||
            revision.editable ||
            (revision.inForce && revision.canRevise)
          }
          kind={
            !revision
              ? "PROOF"
              : revision.inForce
                ? "PROOF_AFTER_APPROVAL"
                : "REVISION"
          }
        />
      )}
    </main>
  );
}
