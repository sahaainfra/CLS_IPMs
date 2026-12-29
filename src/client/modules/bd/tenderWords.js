import { day } from "../../../shared/words/format";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
// Words, days and money of the tender pages in the language of the reader.
export function tenderText(language) {
  const t = (key, values = {}) => say(language, key, values),
    date = (v) => (v ? day(v.slice(0, 10), language) : "—"),
    // A time is kept in UTC and read in India.
    moment = (v) => {
      if (!v) return "—";
      const [on, at] = new Date(Date.parse(v) + 19800000)
        .toISOString()
        .split("T");
      const [hour, minute] = at.split(":").map(Number);
      return (
        day(on, language) +
        ", " +
        (hour % 12 || 12) +
        ":" +
        String(minute).padStart(2, "0") +
        (hour < 12 ? " AM" : " PM")
      );
    },
    money = (v) => (v === null || v === undefined ? "—" : cash(v));
  return { t, date, moment, money };
}
