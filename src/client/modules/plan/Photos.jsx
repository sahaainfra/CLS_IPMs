import { useState } from "react";
import { MapPin } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhotoField } from "../../platform/forms/capture";
import { uploadFile } from "../../platform/files/upload";
import { Sheet } from "../../platform/workdesk/RecordFiles";
import { proofText } from "../../../shared/planPhoto";
import { day } from "./home/homeConfig";
import { Pending } from "../bud/common";
import { todayIST } from "../../../shared/today.js";
const kinds = ["PROGRESS", "MILESTONE", "DELAY", "QUALITY"];
export default function Photos({ project, actor, t, retry, refresh }) {
  const [query, set] = useState({}),
    [picked, open] = useState(null),
    [pins, map] = useState(false),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [page, turn] = useState(1);
  const info = useServerData(true, "plan/photos", project, {}, refresh);
  const photos = useServerData(
    true,
    "core/photos",
    project,
    {
      planning: "1",
      size: "60",
      page,
      ...Object.fromEntries(Object.entries(query).filter(([, v]) => v)),
    },
    refresh,
  );
  const attr = (k) => ({
    value: query[k] || "",
    onChange: (e) => {
      set({ ...query, [k]: e.target.value });
      turn(1);
    },
  });
  if (!info.data || !photos.data)
    return <Pending error={info.error || photos.error} retry={retry} t={t} />;
  const { weekly, activities } = info.data,
    a = activities.find((x) => x.id === query["activityId"]);
  const list = photos.data.filter((f) => !pins || f.meta.lat != null);
  async function save(result) {
    lock(true);
    say("");
    try {
      const file = new File(
        [await (await fetch(result.photo)).blob()],
        "progress.jpg",
        { type: "image/jpeg" },
      );
      const facts = result.facts;
      const { caption } = proofText(a.code, a.title, actor.name, facts);
      const sync = await uploadFile(actor, { file, facts }, "PROOF", caption);
      say(sync.queued ? "Queued offline" : "Photo saved");
      retry();
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className="panel padBox stack photoTools">
        <div className="planPair">
          <label>
            {t("Activity")}
            <select {...attr("activityId")}>
              <option value="">{t("All activities")}</option>
              {activities.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.code} · {a.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Kind")}
            <select {...attr("purpose")}>
              <option value="">{t("All")}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(k[0] + k.slice(1).toLowerCase())}
                </option>
              ))}
            </select>
          </label>
        </div>
        {actor.permissions.includes("core.file.attach") && (
          <div className="planTools">
            {a && !busy ? (
              <PhotoField
                label={t("Progress photo")}
                context={{
                  entityType: weekly ? "plan_documents" : "plan_activities",
                  entityId: weekly || a.id,
                  projectId: project,
                  purpose: query["purpose"] || "PROGRESS",
                  activity_code: a.code,
                  planningUser: actor.name,
                }}
                language={actor.language}
                receive={save}
              />
            ) : (
              <button disabled>
                {t("Progress photo")} · {t(busy ? "Saving" : "Choose activity")}
              </button>
            )}
            <small>{t("Photograph the work, not people")}</small>
          </div>
        )}
        {message && <p role="status">{t(message)}</p>}
        <details>
          <summary>{t("Filter by WBS, person and dates")}</summary>
          <div className="planPair">
            <label>
              {t("WBS")}
              <input {...attr("wbsCode")} />
            </label>
            <label>
              {t("Person")}
              <select {...attr("person")}>
                <option value="">{t("All")}</option>
                {[
                  ...new Map(
                    photos.data.map((f) => [f.person, f.uploadedBy]),
                  ).entries(),
                ].map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("From")}
              <input type="date" {...attr("from")} />
            </label>
            <label>
              {t("To")}
              <input type="date" {...attr("to")} />
            </label>
          </div>
        </details>
      </section>
      {(pins || photos.data.some((f) => f.meta.lat != null)) && (
        <button aria-pressed={pins} onClick={() => map(!pins)}>
          {t("Map pins")}
        </button>
      )}
      {!list.length && <p>{t("No matching photos")}</p>}
      {[
        ...new Set(list.map((f) => todayIST(f.meta.taken_at || f.received_at))),
      ].map((date) => (
        <section key={date}>
          <h2 className="groupTitle">{day(date)}</h2>
          <div className={pins ? "stack" : "proofGrid"}>
            {list
              .filter((f) =>
                (f.meta.taken_at || f.received_at).startsWith(date),
              )
              .map((f) => (
                <button key={f.id} onClick={() => open(f)}>
                  {pins ? (
                    <>
                      <MapPin />
                      {proofText("", "", "", f.meta).pin} ·{" "}
                      {f.meta.activity_code}
                    </>
                  ) : (
                    <img src={f.thumbnailUrl} alt={f.caption || f.name} />
                  )}
                </button>
              ))}
          </div>
        </section>
      ))}
      {page > 1 && (
        <button onClick={() => turn(page - 1)}>{t("Previous")}</button>
      )}
      {photos.data.length === 60 && (
        <button onClick={() => turn(page + 1)}>{t("Next")}</button>
      )}
      {picked && (
        <Sheet
          label={picked.meta.activity_code || picked.name}
          close={() => open(null)}
        >
          <img src={picked.previewUrl} alt={picked.caption} />
          <p>{picked.caption}</p>
          <p>
            {picked.uploadedBy} ·{" "}
            {day(picked.meta.taken_at || picked.received_at)}
          </p>
          <p>
            {picked.meta.entity_type} · {picked.meta.entity_id}
          </p>
          {picked.meta.lat != null && (
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.openstreetmap.org/?mlat=" +
                picked.meta.lat / 1e6 +
                "&mlon=" +
                picked.meta.lng / 1e6
              }
            >
              {t("View map")}
            </a>
          )}
          <div className="chips">
            <a href={picked.downloadUrl} download={picked.name}>
              {t("Download")}
            </a>
            <button onClick={() => open(null)}>{t("Close")}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
