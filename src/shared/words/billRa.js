// The words of the bill and its checklist join the list when its pages open, or on the
// server: the first load of the app does not carry them.
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import words from "./text/billRa.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
