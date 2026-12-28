import { DeskTabs } from "./workdesk/DeskParts";
import {useLiveWords} from "./liveWords";
import { createContext, useContext, useEffect, useState, useRef } from "react";
import { languageNames, say } from "../../shared/words/say.js";
import {
  enqueue,
  discard,
  ownerKey,
  pendingFiles,
  syncItem,
} from "./device/syncQueue";
import { sendFile } from "./files/upload";
import { api } from "./api/client";

const Language = createContext(null);
export function LanguageProvider({ actor, setActor, children }) {
  useLiveWords(actor,setActor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const enabled = actor.flags?.includes("ff.core.words1");
  // The drawer may first open offline, before either script has been painted.
  useEffect(() => {
    if (!enabled || !document.fonts?.load) return;
    function loadMenuFonts() {
      if (!navigator.onLine) return;
      void Promise.allSettled([
        document.fonts.load('600 16px "Noto Sans Telugu"', languageNames.te),
        document.fonts.load('400 16px "Noto Sans Devanagari"', languageNames.hi),
      ]);
    }
    loadMenuFonts();
    window.addEventListener("online", loadMenuFonts);
    return () => window.removeEventListener("online", loadMenuFonts);
  }, [enabled]);
  const owner = ownerKey(actor);
  useEffect(() => {
    document.documentElement.lang = actor.language;
  }, [actor.language]);
  const channel = useRef(null);
  function apply({ owner: from, language }) {
    if (from === owner && Object.hasOwn(languageNames, language)) {
      document.documentElement.lang = language;
      setActor((current) =>
        current && ownerKey(current) === owner
          ? { ...current, language, askAtFirstSignIn: false }
          : current,
      );
    }
  }
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    pendingFiles(actor)
      .then((items) => {
        const pending = items.find((item) => item.language && !item.blocked);
        if (live && pending) apply(pending);
      })
      .catch(() => {});
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("cls-language");
      channel.current.onmessage = (event) => apply(event.data);
    }
    return () => {
      live = false;
      channel.current?.close();
    };
  }, [owner, enabled]);
  async function choose(language) {
    setBusy(true);
    setFailed(false);
    const item = { language, owner, key: crypto.randomUUID() };
    try {
      const previous = (await pendingFiles(actor)).filter(
        (row) => row.language,
      );
      await enqueue(item);
      for (const old of previous) await discard(old);
      apply(item);
      channel.current?.postMessage(item);
      localStorage.setItem("cls:loginLang", language);
      sessionStorage.setItem("cls:loginLang", language);
      await syncItem(item, sendFile);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Language.Provider
      value={
        enabled
          ? {
              printLanguageChoice: actor.printLanguageChoice,
              language: actor.language,
              choose,
              busy,
              failed,
            }
          : null
      }
    >
      {actor.askAtFirstSignIn && enabled ? <LanguagePicker /> : children}
    </Language.Provider>
  );
}

export function LanguagePicker() {
  const context = useContext(Language);
  if (!context) return null;
  const { language, choose, busy, failed } = context;
  return (
    <div
      role="group"
      aria-label={say(language, "Language")}
      className="languagePicker"
    >
      <strong>{say(language, "Language")}</strong>
      <DeskTabs>
        {Object.entries(languageNames).map(([code, name]) => (
          <button
            type="button"
            key={code}
            lang={code}
            disabled={busy}
            aria-pressed={language === code}
            onClick={() => choose(code)}
          >
            {name}
          </button>
        ))}
      </DeskTabs>
      {failed && (
        <p role="alert">{say(language, "Language not saved. Try again.")}</p>
      )}
    </div>
  );
}

export function LanguageSettings({ settings, language, canEdit }) {
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api("core/words/summary", { signal: controller.signal })
      .then(setCounts)
      .catch(() => setCounts(null));
    return () => controller.abort();
  }, []);
  return (
    <>
      <label>
        {say(language, "Default language")}
        <select
          name="defaultLanguage"
          defaultValue={settings.defaultLanguage}
          disabled={!canEdit}
        >
          {Object.entries(languageNames).map(([value, label]) => (
            <option key={value} value={value} lang={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {Object.entries({
        askAtFirstSignIn: "Ask at first sign-in",
        printLanguageChoice: "Choose print language",
      }).map(([key, label]) => (
        <label key={key}>
          <input
            type="checkbox"
            name={key}
            disabled={!canEdit}
            defaultChecked={settings[key]}
          />
          {say(language, label)}
        </label>
      ))}
      {counts && (
        <div>
          <p>{say(language, "Texts: {texts} · Terms: {terms}", counts)}</p>
          <p>
            {say(
              language,
              "Checked: {reviewed} · Exceptions: {exceptions}",
              counts,
            )}
          </p>
          <p>
            {say(language, "Not yet checked by a person: {count}", {
              count: counts.unreviewed,
            })}
          </p>
        </div>
      )}
    </>
  );
}

export function useLanguage() {
  return useContext(Language)?.language ?? "en";
}
export function useWords() {
  const language = useLanguage();
  return (key, values = {}) => say(language, key, values);
}

export function PrintLanguage({ value, onChange, disabled = false }) {
  const context = useContext(Language);
  if (!context?.printLanguageChoice) return null;
  return (
    <select
      aria-label={say(context.language, "Document language")}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {Object.entries(languageNames).map(([code, label]) => (
        <option key={code} lang={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  );
}
