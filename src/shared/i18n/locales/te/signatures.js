import { say } from "../../../words/say.js";
export const signatureText = (language) => (key) =>
  say(language, key === "Loading" ? "Loading|page" : key);
