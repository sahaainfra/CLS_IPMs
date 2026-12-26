import { useState, useEffect } from "react";
import { say, texts, languageNames } from "../../../shared/words/say.js";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
const suggestionTitle="Suggest wording";
export default function WordSuggestion({ actor, close }) {
  const t = (key) => say(actor.language, key);
  const [selected, set] = useState(null),
    [language, lang] = useState(actor.language === "hi" ? "hi" : "te"),
    [error, fail] = useState("");
  useEffect(() => {
    if (selected) return;
    const capture = (e) => {
      const el = e.target.closest(
        "button,label,span,th,td,h1,h2,h3,a,b,strong,p,small,li",
      );
      if (!el || el.closest(".wordPicking")) return;
      e.preventDefault();
      e.stopPropagation();
      const label = el.innerText.trim();
      const found = [...texts].filter(
        ([k]) =>
          say(actor.language, k) === label ||
          say(actor.language, k, {}, { short: true }) === label,
      );
      if (!found.length) {
        fail(t("No results"));
        return;
      }
      set(
        found.map(([key, row]) => ({
          id: row.term || "text:" + key,
          label: row.en,
        })),
      );
      fail("");
    };
    const escape = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", capture, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", capture, true);
      document.removeEventListener("keydown", escape);
    };
  }, [actor.language, selected, close]);
  if (!selected)
    return (
      <div className="wordPicking" role="status">
        {t("Tap a word")} {error}
        <button onClick={close}>{t("Close")}</button>
      </div>
    );
  return (
    <Overlay title={suggestionTitle} close={close} t={t}>
      <form
        className="wordForm"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("core/words/suggest", {
              method: "POST",
              body: {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                language,
              },
            });
            close();
          } catch (err) {
            fail(err.message);
          }
        }}
      >
        <label>
          {t("Words")}
          <select name="wordId">
            {selected.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Language")}
          <select value={language} onChange={(e) => lang(e.target.value)}>
            {["te", "hi"].map((x) => (
              <option value={x} key={x}>
                {languageNames[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("New wording")}
          <input name="text" required />
        </label>
        <label>
          {t("Reason")}
          <input name="reason" />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary">{t("Save")}</button>
      </form>
    </Overlay>
  );
}
