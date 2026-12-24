// The date in India (UTC+5:30), as YYYY-MM-DD. Takes a time as a number, a
// timestamp or a Date. A plain date stays the same date.
export const todayIST = (at = Date.now()) =>
  new Date(new Date(at).getTime() + 19800000).toISOString().slice(0, 10);
