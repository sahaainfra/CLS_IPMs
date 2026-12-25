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
// 18 Dec 2026, 7:00 am.
export const longDateTime = (at) =>
  at
    ? fullDate(at) +
      ", " +
      new Date(at).toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      })
    : "—";
