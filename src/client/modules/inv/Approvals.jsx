import { useState } from "react";
import { rulesPath } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { longDateTime } from "../../../shared/longDate";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { workflowRequest } from "../workflow/api";
import { Shell } from "../proc/parts";
import { Sheet } from "./Receipt";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Everything of Stores that waits for this person, each with the one fact that
// decides.
const groups = [
  ["check", "Check"],
  ["approve", "Approve"],
  ["acknowledge", "Acknowledge"],
];
export default function Approvals({ actor, go, scope, hasPath }) {
  const t = storesText(actor.language),
    say = approvalText(actor.language),
    [version, refresh] = useState(0),
    [busy, lock] = useState(""),
    [failed, fail] = useState({ id: "", words: "" }),
    [back, sendBack] = useState(null),
    { data, error } = useServerData(
      true,
      "inv/approvals",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    name = (x) => (say(x) === x ? t(x) : say(x)),
    title = t("Stores approvals"),
    leave = () => go("/inv", "All", "", scope);
  if (!data) return <Shell {...{ title, back: leave, error, t }} />;
  const open = (r) => {
    location.hash = r.link;
  };
  async function act(r, action, comment = "") {
    lock(r.id);
    fail({ id: "", words: "" });
    try {
      await workflowRequest("tasks/" + r.taskId + "/act", { action, comment });
      sendBack(null);
      refresh((n) => n + 1);
    } catch (e) {
      sendBack(null);
      fail({ id: r.id, words: e.message });
    } finally {
      lock("");
    }
  }
  const none = groups.every(([key]) => !data[key].length);
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={leave}
        primary={
          hasPath(rulesPath) && (
            <button
              type="button"
              onClick={() => go(rulesPath, "All", "", scope)}
            >
              {t("Approval rules")}
            </button>
          )
        }
        phoneAction={false}
      />
      {none && (
        <p className="panel padBox muted">{t("Nothing waits for you")}</p>
      )}
      {groups.map(
        ([key, label]) =>
          data[key].length > 0 && (
            <section key={key} className="storesDecide" data-group={key}>
              <h2>
                {say(label)} <span className="muted">{data[key].length}</span>
              </h2>
              <ul className="panel procCards">
                {data[key].map((r) => (
                  <li key={r.id}>
                    <div>
                      <button
                        type="button"
                        className="finLink"
                        disabled={!r.link}
                        onClick={() => open(r)}
                      >
                        {r.reference}
                      </button>
                      <span className="muted">
                        {r.toProject && r.toProject !== r.project
                          ? r.project + " → " + r.toProject
                          : r.project}
                      </span>
                    </div>
                    <b className="storesFact">
                      {r.fact ? say(r.fact) : name(r.title)}
                      {r.valuePaise !== null &&
                        r.valuePaise !== undefined &&
                        " · " + cash(r.valuePaise)}
                    </b>
                    {r.gateWords && <span>{t(r.gateWords)}</span>}
                    <small>
                      {[
                        name(r.title),
                        r.by,
                        longDateTime(r.since),
                        r.photos > 0 &&
                          t(r.photos + " photo" + (r.photos > 1 ? "s" : "")),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {failed.id === r.id && (
                      <p role="alert">{t(failed.words)}</p>
                    )}
                    <div className="storesActs">
                      {key === "acknowledge" || r.onPaper ? (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => open(r)}
                        >
                          {t(key === "acknowledge" ? "Confirm" : "Open")}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => sendBack(r)}
                          >
                            {t("Send back")}
                          </button>
                          <button
                            type="button"
                            className="primary"
                            disabled={!!busy}
                            onClick={() => act(r, "approve")}
                          >
                            {t(key === "check" ? "Confirm" : "Approve")}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {back && (
        <Sheet
          label={t("Send back") + " · " + back.reference}
          close={() => sendBack(null)}
          t={t}
        >
          <form
            className="storesEntry"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                back,
                "return",
                String(new FormData(e.currentTarget).get("remark")).trim(),
              );
            }}
          >
            <label>
              {t("Reason for sending back")}
              <textarea name="remark" required minLength={5} maxLength={2000} />
            </label>
            <button className="primary" disabled={!!busy}>
              {t("Send back")}
            </button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
