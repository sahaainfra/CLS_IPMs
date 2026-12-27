import { defaultTheme, themes } from "../../shared/themes";

const key = "cls:theme";
const companyTheme = (name) => themes.includes(name) ? name : defaultTheme;
/** Shows a theme and remembers it for the next visit on this device. */
export function applyTheme(theme) {
  const name = companyTheme(theme);
  document.documentElement.dataset.theme = name;
  try {
    localStorage.setItem(key, name);
  } catch {
    // The theme still shows when the browser refuses storage.
  }
}
/** Runs before the first render, so sign-in and reloads keep the last theme. */
export function applySavedTheme() {
  let saved = defaultTheme;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // Storage is blocked. Start with the default theme.
  }
  document.documentElement.dataset.theme = companyTheme(saved);
}
