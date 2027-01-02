// The kinds of papers that the payment runs pay. A module registers its own here;
// this file reads nothing of the other modules.
/** @type {Map<string,{label:string,priority?:string,account?:string,givesBack?:boolean,list:(g:any,codes:string[])=>any[],one:(g:any,id:string)=>any}>} */
export const sources = new Map();
/** A later step brings its own papers here, such as the statutory dues of a
 * month with `priority: "STATUTORY"`. `list` and `one` answer a paper: id, no,
 * about, project, partner {code,name}, totalPaise (what the paper settles in
 * all), taxPaise (TDS already cut on it), otherPaise (other deductions),
 * grossPaise, dueOn, receivedOn, holds [{key,words}], keptPaise (kept back for now),
 * link. `account` is the account that the payment takes down, and with `givesBack`
 * an advance to the supplier is taken back from the paper. */
export const registerPayable = (source, spec) => {
  sources.set(source, spec);
  return () => sources.delete(source);
};
export const givesBack = (source) => !!sources.get(source)?.givesBack;
