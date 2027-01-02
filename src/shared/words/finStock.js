// The words of Stock in the books join the list when its page opens: the first load of the
// app does not carry them.
import { texts } from "./say.js";
import words from "./text/finStock.json" with { type: "json" };
for (const [key, entry] of Object.entries(words)) texts.set(key, entry);
