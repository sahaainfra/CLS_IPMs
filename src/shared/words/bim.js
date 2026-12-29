// The words of BIM join the list when a BIM page opens, or on the server. The
// first load of the app does not carry them (speed rule of the BIM set).
import { texts } from "./say.js";
import { addMessages } from "./serverWording.js";
import bim from "./text/bim.json" with { type: "json" };
for (const [key, entry] of Object.entries(bim)) texts.set(key, entry);
addMessages(Object.keys(bim));
export default bim;
