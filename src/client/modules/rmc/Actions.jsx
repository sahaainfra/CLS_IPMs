import { useState } from "react";
import { api } from "../../platform/api/client";
import { Sheet } from "../../platform/workdesk/RecordFiles";
import { ScanPhotoSheet } from "../../platform/workdesk/ScanPhotoSheet";

export function Actions({ row, actor, follow, t, saved, confirm }) {
  const [photo, open] = useState(false),
    [notice, set] = useState(""),
    [busy, wait] = useState(false);
  const message = notice || (saved?.id === row.id ? saved.message : "");
  async function remind() {
    wait(true);
    try {
      await api("rmc/remind", {
        method: "POST",
        body: { id: row.id, projectId: row.project },
      });
      set("Reminder sent");
    } catch {
      set("Unable to send reminder");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {row.receive && (
        <button
          onClick={() =>
            follow(
              "/rmc/receipt?" +
                new URLSearchParams({ project: row.project, id: row.id }),
            )
          }
        >
          {t("Receive truck")}
        </button>
      )}
      {row.next && (
        <button className="primary" onClick={() => follow(row.next)}>
          {t("Next step")}
        </button>
      )}
      {row.canPhoto && <button onClick={() => open(true)}>{t("Photo")}</button>}
      {row.canRemind && (
        <button disabled={busy || notice === "Reminder sent"} onClick={remind}>
          {t("Remind")}
        </button>
      )}
      {message && <span role="status">{t(message)}</span>}
      {photo && (
        <Sheet label={t("Scan · Photo")} close={() => open(false)}>
          <b>
            {row.title} · {row.project}
          </b>
          <ScanPhotoSheet
            actor={actor}
            t={t}
            project={row.project}
            record={{
              entityType: "rmc_record",
              entityId: row.id,
              purpose: "OTHER",
            }}
            home={(queued) => {
              open(false);
              const message = queued ? "Waiting to send" : "Photo saved";
              // File sync refreshes the dashboard and remounts its detail panel.
              if (confirm) confirm({ id: row.id, message });
              set(message);
            }}
          />
          <button onClick={() => open(false)}>{t("Close")}</button>
        </Sheet>
      )}
    </>
  );
}
