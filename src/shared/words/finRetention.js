// The words of the page of retention and deposits join the list when it opens: the first
// load of the app does not carry them.
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import "./billGuarantees.js";
import words from "./text/finRetention.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
