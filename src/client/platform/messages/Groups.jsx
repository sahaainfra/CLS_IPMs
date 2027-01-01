import { useEffect, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { alertsFlag, approvalView, muteModes, systemSender } from "../../../shared/approvalAlerts";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { api } from "../api/client";
import { Overlay } from "../shell/ShellParts";
import { DeskSection, DeskTabs } from "../workdesk/DeskParts";
import { ApprovalCard } from "./ApprovalCard";
// The groups of the chat: the project, the departments, groups with a list of their
// own, and the private thread of the papers that a person follows.
const changed = "cls-alerts-changed";
export function useGroups(actor) {
  const [groups, set] = useState(null),
    on = !!actor?.flags?.includes(alertsFlag) && actor.permissions.includes(approvalView);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const read = () =>
      api("msg/conversations")
        .then((data) => live && set(data))
        // Without the groups the chat of the project works as before.
        .catch(() => live && set([]));
    read();
    window.addEventListener(changed, read);
    return () => {
      live = false;
      window.removeEventListener(changed, read);
    };
  }, [on]);
  return groups;
}
export const groupTitle = (g, t) =>
  g.kind === "PROJECT"
    ? t("Project team")
    : g.kind === "PERSONAL"
      ? t("Followed by me")
      : g.kind === "DEPARTMENT"
        ? t(g.title)
        : g.title;
/** The messages of one group, read again every half minute and when a choice changed. */
export function useGroup(id) {
  const [state, set] = useState(null);
  useEffect(() => {
    set(null);
    if (!id) return;
    let live = true;
    const read = () => {
      if (!navigator.onLine) return;
      api("msg/conversations/" + id + "/messages")
        .then((d) => {
          if (!live) return;
          set((old) => {
            // Older pages that are open stay on the screen.
            const first = d.messages[0]?.createdAt ?? "",
              kept = (old?.older ?? []).filter((m) => m.createdAt < first);
            return { ...d, older: kept, before: kept.length ? old.before : d.before };
          });
        })
        .catch(() => live && set((old) => old ?? { error: true, messages: [], older: [] }));
    };
    read();
    const timer = setInterval(read, 30000);
    window.addEventListener("online", read);
    window.addEventListener(changed, read);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("online", read);
      window.removeEventListener(changed, read);
    };
  }, [id]);
  const older = () =>
    api("msg/conversations/" + id + "/messages", { query: { before: state.before } }).then((d) =>
      set((old) => ({ ...old, older: [...d.messages, ...old.older], before: d.before })),
    );
  return { ...(state ?? { messages: [], older: [] }), ready: !!state, all: [...(state?.older ?? []), ...(state?.messages ?? [])], showOlder: older };
}
export function GroupTabs({ groups, chosen, choose, t }) {
  return (
    <DeskTabs label={t("Groups")} className="chatGroups">
      {groups.map((g) => (
        <button key={g.id} type="button" aria-pressed={g.id === chosen} onClick={() => choose(g)}>
          {groupTitle(g, t)}
        </button>
      ))}
    </DeskTabs>
  );
}
const time = (at) =>
  new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export function GroupMessage({ m, t, language, go, project }) {
  return (
    <div data-message-id={m.id} data-kind={m.kind} className={"bubble mediaBubble" + (m.mine ? " mine" : "") + (m.cards ? " apBubble" : "")}>
      <b>{m.cards ? systemSender : m.sender}</b>
      {m.kind === "DIGEST" && <p className="apMore">{t("Approvals together: {n}", { n: m.cards.length })}</p>}
      {m.text}
      {m.cards?.map((card) => (
        <ApprovalCard key={card.id} {...{ card, language, go, project }} />
      ))}
      {m.kind !== "CARD" && <small className="apTime">{time(m.createdAt)}</small>}
    </div>
  );
}
/** On, muted below an amount, or off; in words for the heading. */
export const alertWords = (a, t) =>
  t("Approval alerts") + ": " + (a.mode === "BELOW" ? t("Muted below {amount}", { amount: cash(a.belowPaise) }) : t(muteModes[a.mode]));
export function AlertChoice({ group, close, language }) {
  const t = (key, values = {}) => say(language, key, values),
    { alerts } = group,
    [mode, pick] = useState(alerts.mode),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef(crypto.randomUUID());
  async function save(e) {
    e.preventDefault();
    const rupees = Number(new FormData(e.currentTarget).get("below") || 0);
    lock(true);
    try {
      await api("ntf/approval-mutes/" + group.id, {
        method: "PUT",
        key: key.current,
        body: { mode, belowPaise: mode === "BELOW" ? Math.round(rupees * 100) : null },
      });
      window.dispatchEvent(new Event(changed));
      close();
    } catch (x) {
      key.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={t("Approval alerts")} close={close} t={t}>
      <form className="alertChoice" onSubmit={save}>
        <fieldset>
          <legend>{groupTitle(group, t)}</legend>
          {Object.entries(muteModes).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => pick(value)} />
              {t(label)}
            </label>
          ))}
        </fieldset>
        {mode === "BELOW" && (
          <label>
            {t("Amount in rupees")}
            <input name="below" type="number" inputMode="decimal" min="1" step="0.01" required defaultValue={alerts.belowPaise ? alerts.belowPaise / 100 : ""} />
          </label>
        )}
        {alerts.keepsConfidential && <p>{t("As head of this group you keep the confidential cards.")}</p>}
        {error && <p role="alert">{t(error)}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
      <div className="alertFollow">
      <DeskSection title={t("Follow in my own chat")} icon={BellRing} initial={false}>
        <Follows t={t} />
      </DeskSection>
      </div>
    </Overlay>
  );
}
function Follows({ t }) {
  const [list, set] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    api("ntf/approval-follows")
      .then((d) => live && set(d))
      .catch((e) => live && fail(e.message));
    return () => {
      live = false;
    };
  }, []);
  async function follow(x, following) {
    fail("");
    try {
      set(await api("ntf/approval-follows/" + x.docType, { method: "PUT", body: { following } }));
      window.dispatchEvent(new Event(changed));
    } catch (e) {
      fail(e.message);
    }
  }
  if (!list) return error ? <p role="alert">{t(error)}</p> : <p role="status">{t("Loading")}</p>;
  // One name may stand for several kinds of papers, like a purchase order and its release.
  return (
    <div className="alertChoice">
      <p>{t("You get a card for each paper of this kind that you may open.")}</p>
      {error && <p role="alert">{t(error)}</p>}
      <fieldset>
        {list.map((x, i) => (
          <label key={x.docType}>
            <input type="checkbox" checked={x.following} onChange={(e) => follow(x, e.target.checked)} />
            {t(x.title)}
            {list.some((y, j) => j !== i && y.title === x.title) && <small>{x.docType}</small>}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
