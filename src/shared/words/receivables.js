// The words of the receivables of Accounts join the list when their
// page opens, or on the server: the first load of the app does not carry them.
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import words from "./text/receivables.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
