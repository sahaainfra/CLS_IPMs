import { languages, say } from "../../../shared/words/say.js";
const keys = {
  item: "Item code",
  machine: "Machine code",
  series: "Number series",
  next: "Next code:",
  when: "(given when you send)",
  note: "This code may change if someone sends first.",
  refresh: "Refresh preview",
  loading: "Checking the next code…",
  error: "Preview unavailable",
  retry: "Try again",
};
export const numberingLabels = Object.fromEntries(
  languages.map((language) => [
    language,
    Object.fromEntries(
      Object.entries(keys).map(([id, key]) => [id, say(language, key)]),
    ),
  ]),
);
