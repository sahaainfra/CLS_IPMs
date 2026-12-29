// "No concrete before the OK." The batching plant asks here before it releases a
// request to batching. The module that knows the pour cards (Quality) gives its answers
// when it loads. With nobody to answer nothing is released: the gate fails closed.
//   gate(g, pour, { started })  { stop, cardId, reference, word, holds } : stop holds the
//                         words that lock the request, or null. started: a request that is
//                         being batched already and has no card goes on.
//   link(g, pour, cardId) puts a request on a card
//   unlink(g, pour)      takes a request that is given up off its card
//   cards(g, projectId)   the cards that wait for a request
//   limits(g, pour)       { least, most, minutes } of a load, null where there is none
//   refused(g, ticket)    a load that went back
import { check } from "../eng/validators.js";
let source = null;
export function registerPourGate(answers) {
  source = answers;
  return () => (source = null);
}
export const pourGate = new Proxy(
  {},
  {
    get: (_, name) => (...args) => {
      check(source, 409, "The pour cards cannot be read now");
      return source[name](...args);
    },
  },
);
