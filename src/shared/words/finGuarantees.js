// The words of Guarantees and EMD (ERP-171) join the list when the page opens, or on the
// server: the first load of the app does not carry them. What Client billing says already
// of its guarantees is not written again.
import "./billDeductions.js";
import "./billGuarantees.js";
import "./billTerms.js";
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import words from "./text/finGuarantees.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
