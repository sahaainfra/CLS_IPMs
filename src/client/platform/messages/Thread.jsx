import { useState, useEffect } from "react";
import { Check, ScanLine } from "lucide-react";
import { api } from "../api/client";
import { chatText } from "./labels";
import { say } from "../../../shared/words/say";
import { sendMedia } from "./outbox";
import { ownerKey } from "../device/syncQueue";
import { GroupMessage } from "./Groups";
// The photos of the project and the cards of its group stand in one order of time. A
// message that says nothing of its time stays behind the one before it.
function inOrder(media, cards) {
  let last = "";
  return [
    ...media.map((m) => ({ at: (last = m.createdAt ?? last), m })),
    ...cards.map((m) => ({ at: m.createdAt, m })),
  ]
    .sort((x, y) => x.at.localeCompare(y.at))
    .map((x) => x.m);
}
export function useThread(project) {
  const [data, set] = useState(null);
  useEffect(() => {
    if (!project) return;
    let current = 0,
      last = "",
      read = 0;
    // Photo links live for 15 minutes, so the whole page is read again before.
    function next() {
      refresh(Date.now() - read < 600000 ? last : "");
    }
    const all = () => refresh("");
    function refresh(after) {
      if (!navigator.onLine) return;
      const id = ++current;
      api("msg/media", { project, query: after ? { after } : {} })
        .then((result) => {
          if (current !== id) return;
          last = result.messages.at(-1)?.id ?? (result.newer ? after : "");
          if (!result.newer) {
            read = Date.now();
            return set(result);
          }
          set((old) => ({
            ...result,
            messages: [...(old?.messages ?? []), ...result.messages],
          }));
        })
        .catch(() => {
          if (current !== id) return;
          last = "";
          set({ error: true });
        });
    }
    all();
    const timer = setInterval(next, 30000);
    window.addEventListener("online", all);
    window.addEventListener("cls-files-synced", all);
    return () => {
      current++;
      clearInterval(timer);
      window.removeEventListener("online", all);
      window.removeEventListener("cls-files-synced", all);
    };
  }, [project]);
  return data;
}
export function SharePhoto({ actor, file }) {
  const [state, set] = useState("Share in Chat"),
    [key] = useState(() => crypto.randomUUID());
  const t = chatText(actor.language);
  async function share() {
    set("Waiting to send");
    try {
      await sendMedia(
        file.meta.project_id,
        { fileId: file.id },
        key,
        ownerKey(actor),
      );
      set("Shared");
    } catch {
      set("Try again");
    }
  }
  return (
    <button
      disabled={["Waiting to send", "Shared"].includes(state)}
      onClick={share}
    >
      {t(state)}
    </button>
  );
}
function Pending({ item, t }) {
  const [src, set] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(item.file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file]);
  return (
    <div className="bubble mine mediaBubble pendingMedia">
      <div>{src && <img src={src} alt={t("Site photo")} />}</div>
      <span role="status">
        {t(item.blocked ? "Unable to send" : "Waiting to send")}
      </span>
    </div>
  );
}
export function Thread({ data, queue, follow, t, language, cards = null, go = null, project = "" }) {
  return (
    <>
      {data?.error && <p role="alert">{t("Chat unavailable")}</p>}
      {cards?.error && <p role="alert">{t("Alerts unavailable")}</p>}
      {cards?.ready && !cards.error && !cards.all.length && !data && (
        <p className="muted">{t("No alert yet")}</p>
      )}
      {inOrder(data?.messages ?? [], cards?.all ?? []).map((message) => {
        if (message.kind)
          return <GroupMessage key={message.id} m={message} {...{ language, go, project }} t={(k, v = {}) => say(language, k, v)} />;
        const {
          id,
          mine,
          sender,
          noAccess,
          photo,
          facts,
          code,
          linkedRecord: r,
        } = message;
        return (
          <div
            key={id}
            data-message-id={id}
            className={"bubble mediaBubble" + (mine ? " mine" : "")}
          >
            {noAccess ? (
              t("No access")
            ) : (
              <>
                {!mine && <b>{sender}</b>}
                {photo && (
                  <>
                    <img src={photo} alt={t("Site photo")} />
                    <div className="stamp">
                      {new Date(facts.taken_at).toLocaleString(
                        language === "te" ? "te-IN" : "en-IN",
                        {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Kolkata",
                        },
                      )}{" "}
                      ·{" "}
                      {facts.lat == null
                        ? t("GPS unavailable")
                        : [facts.lat, facts.lng]
                            .map((n) => (n / 1e6).toFixed(5))
                            .join(", ")}{" "}
                      · <span>{facts.projectId}</span>
                    </div>
                  </>
                )}
                {r && (
                  <button
                    className={code ? "scanCard" : "status Done"}
                    onClick={() => follow(r.path)}
                  >
                    {code ? (
                      <>
                        <ScanLine size={18} />
                        {code} · {r.name}
                      </>
                    ) : (
                      <>
                        <Check size={16} />
                        {t("Added to")} {r.id} · {r.name}
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
      {queue.map((item) => (
        <Pending key={item.key} item={item} t={t} />
      ))}
    </>
  );
}
