// Every module registers its events in its own file. One module a line.
import "../../inv/posting-events.js";
import "../../proc/posting-events.js";
import "../../plant/posting-events.js";
import "../../rmc/posting-events.js";
import "../../pay/posting-events.js";
import "../../ctr/posting-events.js";
import "../../site/posting-events.js";
import "../../qa/posting-events.js";
import "../../hse/posting-events.js";
import "../../bill/posting-events.js";
import "../../proj/posting-events.js";
import "../../bd/posting-events.js";
import "../../shut/posting-events.js";
import "../../bud/posting-events.js";
import "../posting-events.js";
import "../centres/posting-events.js";
import "../payment-events.js";
export { awaitedEvents, moduleChecks, postingEvents } from "./registry.js";
