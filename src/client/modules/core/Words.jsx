import { useState, useEffect } from "react";
import { api } from "../../platform/api/client";
import { say, languageNames } from "../../../shared/words/say.js";
import { Overlay } from "../../platform/shell/ShellParts";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { reportDocument } from "../../platform/print/reportDocument";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { excelRows } from "../est/excel";
const root = "core/words";
const post = (path, body) => api(root + "/" + path, { method: "POST", body });
const states = ["Not checked", "Checked", "Corrected", "Waiting", "Suggested"];
function Language({ value, change, t }) {
  return (
    <select
      aria-label={t("Language")}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {["te", "hi"].map((code) => (
        <option key={code} value={code}>
          {languageNames[code]}
        </option>
      ))}
    </select>
  );
}
function Imports({ t, done }) {
  const [input, set] = useState(
      /** @type {{text?:string,rows?:string[][]}} */ ({ text: "" }),
    ),
    [preview, show] = useState(null),
    [error, fail] = useState("");
  async function run(confirm) {
    try {
      const result = await post(confirm ? "import" : "import/preview", {
        ...input,
        preview: preview?.preview,
      });
      if (confirm) done();
      else show(result);
      fail("");
    } catch (err) {
      fail(err.message);
    }
  }
  return (
    <div className="wordForm">
      <label>
        {t("Bring in marks")}
        <input
          type="file"
          accept=".xlsx"
          onChange={async (e) => {
            show(null);
            try {
              const rows = await excelRows(e.target.files[0], "Words");
              const head = rows[0],
                indices = [
                  "Telugu OK?",
                  "Correct Telugu",
                  "Hindi OK?",
                  "Correct Hindi",
                ].map((k) => head.indexOf(k));
              set({
                rows: [
                  head,
                  ...rows
                    .slice(1)
                    .filter(
                      (row) =>
                        indices.some((i) => row[i]) || row.includes("=FORMULA"),
                    ),
                ],
              });
              fail("");
            } catch (err) {
              fail(err.message);
              set({ text: "" });
            }
          }}
        />
      </label>
      <textarea
        aria-label={t("Words")}
        value={input.text ?? ""}
        onChange={(e) => {
          set({ text: e.target.value });
          show(null);
        }}
      />
      <button onClick={() => run(false)}>{t("Preview")}</button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <button
            className="primary"
            disabled={!preview.rows.some((r) => r.key)}
            onClick={() => run(true)}
          >
            {t("Confirm")}
          </button>
          {preview.rows.map((r, i) => (
            <div key={i} className="wordHistory">
              {r.id} · {r.current} {r.wording && " → " + r.wording}
              <p>{r.error || t(r.state)}</p>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function Settings({ t, options, done }) {
  const [language, change] = useState("te"),
    [error, fail] = useState("");
  async function save(b) {
    try {
      await post("settings", b);
      done();
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <form
      className="wordForm"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          ...Object.fromEntries(new FormData(e.currentTarget)),
          language,
        });
      }}
    >
      {Object.entries({
        words_second_person: "Ask a second person",
        words_suggest: "Allow suggestions",
        words_new_word_note: "Show changed words",
      }).map(([key, label]) => (
        <button
          type="button"
          key={key}
          aria-pressed={!!options[key]}
          onClick={() => save({ [key]: !options[key] })}
        >
          {options[key] ? "✓ " : "○ "}
          {t(label)}
        </button>
      ))}
      <Language {...{ t, value: language, change }} />
      <select name="authority" aria-label={t("Settings")}>
        <option value="edit">{t("Word editor")}</option>
        <option value="approve">{t("Word approver")}</option>
      </select>
      <label>
        {t("Login name")}
        <input required name="login" />
      </label>
      <button className="primary">{t("Save")}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function Fit({ room, draft, t }) {
  if (!room) return null;
  const context = document.createElement("canvas").getContext("2d");
  context.font = room.size + "px " + getComputedStyle(document.body).fontFamily;
  const fits = (value) =>
    !!value && context.measureText(value).width <= room.px;
  return (
    <output>
      {fits(draft.text)
        ? t("Fits")
        : fits(draft.short)
          ? t("Fits with the short form")
          : t("Use a shorter word") + " · " + room.place}
    </output>
  );
}
function Word({ actor, t, id, language, done, skip }) {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [draft, edit] = useState(null),
    [busy, wait] = useState(false);
  const path = encodeURIComponent(id);
  useEffect(() => {
    const c = new AbortController();
    api(root + "/" + path, { signal: c.signal })
      .then(set)
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [path]);
  if (!data) return <p>{error || t("Loading")}</p>;
  const { word, values, history, room } = data,
    value = values[language];
  const may = (authority) =>
    actor.wordAssignments?.some(
      (r) => r.language === language && r.authority === authority,
    );
  async function send(action, body) {
    wait(true);
    try {
      const result = await post(action, body);
      if (result.warning) window.alert(result.warning);
      done();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="wordReview">
      <h2>{word.en}</h2>
      <small>{word.context || word.group}</small>
      {value && (
        <>
          <strong lang={language}>{value.text}</strong>
          <div className="wordActions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                send(path + "/review", {
                  language,
                  textSeen: value.text,
                  answer: "Right",
                })
              }
            >
              {t("Right")}
            </button>
            {may("edit") && (
              <button
                onClick={() => edit({ text: value.text, short: value.short })}
              >
                {t("Correct")}
              </button>
            )}
            {skip && <button onClick={skip}>{t("Skip")}</button>}
          </div>
          {draft && (
            <form
              className="wordForm"
              onSubmit={(e) => {
                e.preventDefault();
                send(path + "/correct", {
                  ...draft,
                  language,
                  textSeen: value.text,
                });
              }}
            >
              {Object.entries({
                text: "New wording",
                short: "Short form",
                reason: "Reason",
              }).map(([key, label]) => (
                <label key={key}>
                  {t(label)}
                  <input
                    value={draft[key] || ""}
                    required={key === "text"}
                    onChange={(e) => edit({ ...draft, [key]: e.target.value })}
                  />
                </label>
              ))}
              <Fit {...{ room, draft, t }} />
              <button className="primary" disabled={busy}>
                {t("Save")}
              </button>
            </form>
          )}
          <div className="wordSample" lang={language}>
            <button type="button">
              {draft?.short || draft?.text || value.short || value.text}
            </button>
            <div>{draft?.text || value.text}</div>
            <strong>{draft?.text || value.text}</strong>
          </div>
          {room && (
            <a href={"#" + room.path}>
              {room.place} · {room.px + " px"}
            </a>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <strong>{t("History")}</strong>
      {history
        .filter((h) => h.language === language)
        .map((h) => (
          <div className="wordHistory" key={h.id}>
            <b>{t(h.state)}</b> {h.old_text} → {h.new_text}
            <small>
              {h.created_by} · {h.reason} {h.decision_reason}
            </small>
            <div className="wordActions">
              {h.state === "Suggested" && may("edit") && (
                <button
                  onClick={() =>
                    edit({
                      text: h.new_text,
                      short: h.new_short,
                      suggestionId: h.id,
                    })
                  }
                >
                  {t("Use suggestion")}
                </button>
              )}
              {h.state === "Waiting" && may("approve") && (
                <button
                  disabled={busy}
                  onClick={() => send("changes/" + h.id + "/approve", {})}
                >
                  {t("Approve")}
                </button>
              )}
              {((h.state === "Waiting" && may("approve")) ||
                (h.state === "Suggested" && may("edit"))) && (
                <button
                  disabled={busy}
                  onClick={() =>
                    send("changes/" + h.id + "/not-taken", {
                      reason: window.prompt(t("Reason")) || "",
                    })
                  }
                >
                  {t("Not taken")}
                </button>
              )}
              {h.state === "Live" &&
                history.find((r) => r.language === language && r.revision)
                  ?.id === h.id &&
                (may("edit") || may("approve")) && (
                  <button
                    disabled={busy}
                    onClick={() => send("changes/" + h.id + "/undo", {})}
                  >
                    {t("Undo")}
                  </button>
                )}
            </div>
          </div>
        ))}
      {data.reviews
        .filter((r) => r.language === language)
        .map((r) => (
          <p key={r.id}>
            {r.reviewed_by} · {r.text_seen} · {r.reviewed_at.slice(0, 10)}
          </p>
        ))}
    </section>
  );
}
export default function Words({ actor, go }) {
  const t = (k) => say(actor.language, k);
  const [language, change] = useState(actor.language === "hi" ? "hi" : "te"),
    [q, search] = useState(""),
    [state, filter] = useState(""),
    [group, groupBy] = useState("");
  const [page, move] = useState(1),
    [data, set] = useState(null),
    [refresh, reload] = useState(0),
    [error, fail] = useState("");
  const [word, select] = useState(
      new URLSearchParams(location.hash.split("?")[1]).get("word"),
    ),
    [mode, open] = useState("");
  const [at, position] = useState(0);
  const bookmark =
    "cls:review:" +
    JSON.stringify([actor.companyId, actor.userId, language, q, state, group]);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        api(root, {
          query: { q, state, group, language, page: String(page) },
          signal: c.signal,
        })
          .then((r) => {
            if (!c.signal.aborted) {
              set(r);
              fail("");
            }
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          }),
      150,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, state, group, language, page, refresh]);
  const close = () => {
    open("");
    select(null);
  };
  const done = () => {
    close();
    reload((n) => n + 1);
  };
  function advance() {
    const next = at + 1;
    const last = (page - 1) * 50 + next >= data.total;
    localStorage.setItem(bookmark, String(last ? 0 : (page - 1) * 50 + next));
    if (last || next >= data.rows.length) {
      done();
      return;
    }
    position(next);
  }
  const selectFilter = (label, value, set, items) => (
    <select
      aria-label={t(label)}
      value={value}
      onChange={(e) => {
        set(e.target.value);
        move(1);
      }}
    >
      <option value="">{t("All") + " · " + t(label)}</option>
      {items.map((v) => (
        <option key={v} value={v}>
          {label === "Group" ? v : t(v)}
        </option>
      ))}
    </select>
  );
  const current =
    mode === "Words to check"
      ? data?.page === page
        ? data.rows[at]?.id
        : null
      : word;
  return (
    <section className="wordsPage">
      <PageHeader
        title={t("Words")}
        parent={t("Administration")}
        back={() => go("/home")}
        t={t}
        primary={
          <button
            disabled={!data?.total}
            onClick={() => {
              const n = Number(localStorage.getItem(bookmark)) || 0;
              move(Math.floor(n / 50) + 1);
              position(n % 50);
              open("Words to check");
            }}
          >
            {t("Words to check")}
          </button>
        }
        secondary={
          <button onClick={() => open("Bring in marks")}>
            {t("Bring in marks")}
          </button>
        }
        more={
          <>
            {actor.permissions.includes("core.company.manage") && (
              <button onClick={() => open("Settings")}>{t("Settings")}</button>
            )}
            <a
              href={
                "/api/v1/core/words/export?" +
                new URLSearchParams({ q, state, group, language })
              }
              download
            >
              {t("Excel")}
            </a>
            {data?.rows.length > 0 && (
              <DownloadButtons
                t={t}
                formats={["pdf"]}
                report={async () =>
                  reportDocument({
                    key: "word-register",
                    chain: "projects",
                    title: t("Words"),
                    period: new Date().toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    }),
                    project: "All",
                    filters: [q, state, group, language]
                      .filter(Boolean)
                      .join(" · "),
                    user: actor,
                    columns: ["en", "te", "hi", "state"].map((key) => ({
                      key,
                      label: languageNames[key] || t("Status"),
                      width: 25,
                    })),
                    rows: (
                      await api(root + "/export", {
                        query: { q, state, group, language, format: "print" },
                      })
                    ).rows,
                    approved: false,
                  })
                }
              />
            )}
          </>
        }
      />
      <Toolbar
        t={t}
        active={!!state || !!group}
        search={
          <input
            type="search"
            placeholder={t("Search")}
            aria-label={t("Search")}
            value={q}
            onChange={(e) => {
              search(e.target.value);
              move(1);
            }}
          />
        }
        filters={
          <>
            <Language
              value={language}
              change={(v) => {
                change(v);
                move(1);
              }}
              t={t}
            />
            {selectFilter("Group", group, groupBy, data?.groups || [])}
            {selectFilter("Status", state, filter, states)}
          </>
        }
      />
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="wordRows">
            {data.rows.map((r) => (
              <button
                className="workRow"
                key={r.id}
                onClick={() => select(r.id)}
              >
                <span>
                  {r.en}
                  <small>{r.meaning}</small>
                </span>
                <span className="wordPair">
                  <span lang="te">{r.te}</span>
                  <span lang="hi">{r.hi}</span>
                </span>
                <span className="wordState">
                  {t(r.state)}
                  {r.suggestions > 0 && " · " + r.suggestions}
                  {!!r.conflict && t("Review release conflict")}
                </span>
              </button>
            ))}
          </div>
          <div className="wordActions">
            <button disabled={page <= 1} onClick={() => move(page - 1)}>
              {t("Previous")}
            </button>
            <span>
              {page} / {Math.max(1, Math.ceil(data.total / 50))} · {data.total}
            </span>
            <button
              disabled={page * 50 >= data.total}
              onClick={() => move(page + 1)}
            >
              {t("Next")}
            </button>
          </div>
        </>
      )}
      {(current || mode) && (
        <Overlay title={mode || "Words"} close={close} t={t}>
          {mode === "Bring in marks" ? (
            <Imports {...{ t, done }} />
          ) : mode === "Settings" ? (
            <Settings {...{ t, done }} options={data.options} />
          ) : current ? (
            <Word
              key={current}
              {...{ actor, t, language }}
              id={current}
              done={mode ? advance : done}
              skip={mode ? advance : null}
            />
          ) : (
            <p>{t("Loading")}</p>
          )}
        </Overlay>
      )}
    </section>
  );
}
