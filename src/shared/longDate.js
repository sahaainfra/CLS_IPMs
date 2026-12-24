// A day as 18 Dec 2026, on screens and papers.
export const fullDate = (at) =>
  at
    ? new Date(at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";
