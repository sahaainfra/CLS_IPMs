// The events that post into the books. A module registers its own events in its
// file posting-events.js: what the event is, and how its figures are read from
// its paper. Accounts owns the rules, which are data (fin_posting_rules).
/** What a reader gives: the parts of the paper, each a figure with its amount
 * and the places it belongs to.
 * @typedef {{figure?:string,amountPaise:number,project?:string|null,wbs?:string|null,costCode?:string|null,budgetLine?:string|null,
 *  machine?:string|null,employee?:string|null,department?:string|null,partner?:{code:string|null,name:string}|null,
 *  store?:string|null,itemCategory?:string|null,reference?:string|null,accounts?:Record<string,string|null>}} Part */
/**
 * @typedef {{module:string,label:string,step:number,group?:string|((row:any)=>string),memo?:string,
 *  read?:(x:{s:any,row:any,payload:any,base:any})=>{common?:any,parts:Part[]}}} PostingEvent */
/** @type {Map<string,PostingEvent>} */
export const postingEvents = new Map();
/** Events of the books that no module sends yet, with the act that will.
 * @type {Map<string,{module:string,label:string,step:number,act:string}>} */
export const awaitedEvents = new Map();
/** `group` names the journal of the paper: the events of one group on the same
 * paper make one journal together. A function names it from the row of the queue. `memo` says why an event makes none.
 * @param {string} name @param {PostingEvent} spec */
export function definePostingEvent(name, spec) {
  if (postingEvents.has(name))
    throw Error("Posting event defined twice: " + name);
  awaitedEvents.delete(name);
  postingEvents.set(name, spec);
}
/** @param {string} name @param {{module:string,label:string,step:number,act:string}} spec */
export function awaitPostingEvent(name, spec) {
  if (!postingEvents.has(name)) awaitedEvents.set(name, spec);
}
/** What a module says it approved in a month, against the lines of the books.
 * `sql` answers id, no, project, amount for ?1 company, ?2 and ?3 the first and
 * the last day. The books are the lines of `events` with one of `figures` on the
 * side of the rule.
 * @type {{module:string,label:string,sql:string,events:string[],figures:string[],side:"DR"|"CR"}[]} */
export const moduleChecks = [];
export const definePostingCheck = (check) => moduleChecks.push(check);
