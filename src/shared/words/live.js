// The browser owns one active session. On Node the provider reads AsyncLocalStorage.
let current = new Map();
let provide = () => current;
export function setWordProvider(fn) {
  provide = fn;
}
export function useWordChanges(rows) {
  current = new Map(rows.map((row) => [row.id + "|" + row.language, row]));
}
export function liveWord(id, language) {
  return provide()?.get(id + "|" + language);
}
