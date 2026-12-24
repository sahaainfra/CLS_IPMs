import { useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { applyTheme } from "../../platform/theme";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { themeNames, themes } from "../../../shared/themes";
import { themeText } from "./labels";
import "./theme.css";

function Sample({ theme, t }) {
  return (
    <span className="themeSample" data-theme={theme} aria-hidden="true">
      <span className="themeBar">
        <b>CLS Infra ERP</b>
        <span className="themeLink">{t("Link")}</span>
      </span>
      <span className="themeParts">
        <span className="themeTab">{t("Selected tab")}</span>
        <span className="themeButton">{t("Button")}</span>
      </span>
    </span>
  );
}
export default function ThemePage({ actor, go }) {
  const t = themeText(actor.language);
  const [revision, reload] = useState(0);
  const { data, error } = useServerData(
    true,
    "core/theme",
    "",
    undefined,
    String(revision),
    true,
  );
  const [picked, pick] = useState("");
  const [state, setState] = useState({ busy: false, error: null, done: false });
  const request = useRef(null);
  const choice = picked || data?.theme;
  async function save() {
    const body = { theme: choice, version: data.version };
    const signature = JSON.stringify(body);
    // A retry after a lost reply reuses its key, so it saves only once.
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setState({ busy: true, error: null, done: false });
    try {
      const saved = await api("core/theme", {
        method: "PATCH",
        body,
        key: request.current.key,
      });
      applyTheme(saved.theme);
      pick("");
      setState({ busy: false, error: null, done: true });
      reload((n) => n + 1);
    } catch (e) {
      setState({ busy: false, error: e, done: false });
    }
  }
  const button = (
    <button
      type="button"
      className="primary"
      disabled={!data || state.busy || choice === data.theme}
      onClick={save}
    >
      {t(state.busy ? "Saving" : "Save")}
    </button>
  );
  return (
    <section className="themePage stack">
      <PageHeader
        title={t("Colour theme")}
        parent={t("Administration")}
        back={() => go("/home")}
        primary={button}
        phoneAction
        t={t}
      />
      {!data ? (
        <div className="panel padBox stack">
          {error ? (
            <>
              <ApiState error={error} t={t} />
              <button type="button" onClick={() => reload((n) => n + 1)}>
                {t("Try again")}
              </button>
            </>
          ) : (
            <p role="status">{t("Loading…")}</p>
          )}
        </div>
      ) : (
        <>
          <fieldset className="themeChoices" disabled={state.busy}>
            <legend>
              {t("The theme changes for everyone in the company.")}
            </legend>
            {themes.map((theme) => (
              <label key={theme} className="panel">
                <input
                  type="radio"
                  name="theme"
                  value={theme}
                  checked={choice === theme}
                  onChange={() => {
                    pick(theme);
                    setState({ busy: false, error: null, done: false });
                  }}
                />
                <b>
                  {themeNames[theme][actor.language] ?? themeNames[theme].en}
                </b>
                {data.theme === theme && (
                  <span className="status">{t("In use")}</span>
                )}
                <Sample theme={theme} t={t} />
              </label>
            ))}
          </fieldset>
          <div aria-live="polite">
            {state.done && <p>{t("Theme saved")}</p>}
          </div>
          {state.error && (
            <div role="alert" className="stack">
              <ApiState error={state.error} t={t} />
              {state.error.status === 409 && (
                <button
                  type="button"
                  onClick={() => {
                    pick("");
                    setState({ busy: false, error: null, done: false });
                    reload((n) => n + 1);
                  }}
                >
                  {t("Reload")}
                </button>
              )}
            </div>
          )}
          <PhoneActionBar t={t}>{button}</PhoneActionBar>
        </>
      )}
    </section>
  );
}
