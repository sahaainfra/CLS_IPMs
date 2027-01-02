// The quality part of the monthly rating of a subcontractor comes from the audit of that
// month, when Quality made one. Quality gives its answer when it loads; Subcontracts asks
// here while it rates, so that the score goes into the rating once.
//   score(s, projectId, subcontractorId, period)  { reference, score } or null, score 0 to 100
let source = null;
export function registerQualityScore(fn) {
  source = fn;
  return () => (source = null);
}
export const qualityScore = (...asked) => source?.(...asked) ?? null;
