// The page order matches the existing HR navigation registry, starting at page 43.
export const developmentPages = [
  ["cards", "labour/cards"],
  ["self", "my-hr"],
  ["history", "my-hr/attendance"],
  ["profile", "my-hr/profile"],
  ["letters", "my-hr/letters"],
  ["team", "my-team"],
  ["calendar", "training"],
  ["session", "training/session"],
  ["certificates", "training/certifications"],
  ["skills", "training/skills"],
  ["compliance", "training/compliance"],
  ["mine", "training/mine"],
  ["course", "training/setup"],
  ["performance", "performance"],
  ["teamGoals", "performance/team"],
  ["goal", "performance/goals"],
  ["appraisal", "performance/review"],
  ["reviews", "performance/reviews"],
];
export const documents = [
  "profile",
  "letters",
  "course",
  "session",
  "goal",
  "appraisal",
];
export const pathFor = (kind) => developmentPages.find(([k]) => kind === k)[1];
