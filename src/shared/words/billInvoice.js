// The words of the tax invoice and its notes join the list when their
// page opens, or on the server: the first load of the app does not carry them.
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import words from "./text/billInvoice.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
