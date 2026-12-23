export function proofText(code, title, name, facts) {
  const when = new Date(facts.taken_at)
    .toLocaleString("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(",", "");
  const pin =
    facts.lat == null || facts.lng == null
      ? null
      : [facts.lat / 1e6, facts.lng / 1e6].join(", ");
  return {
    caption: [code, title, when].filter(Boolean).join(" · "),
    stamp: [code, name, when, pin].filter(Boolean).join(" · "),
    pin,
  };
}
