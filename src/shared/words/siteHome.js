// The words of the Site work dashboard join the list when its page opens, or on
// the server: the first load of the app does not carry them.
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import words from "./text/siteHome.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
addMessages(Object.keys(words));
