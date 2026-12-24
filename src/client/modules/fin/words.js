import { finLabels } from "../../../shared/i18n/locales/te/fin";
import { words } from "../updates/labels";
export const finText = (lang) => (key) => {
  if (lang !== "te") return key;
  const waits = /^Waits for Rev (\d+)$/.exec(key);
  if (waits) return "Rev " + waits[1] + " కోసం వేచి ఉంది";
  const since = /^From (\d.+)$/.exec(key);
  if (since) return since[1] + " నుంచి";
  const revision = /^Budget Rev (\d+) · Cost code mapping$/.exec(key);
  if (revision) return "బడ్జెట్ Rev " + revision[1] + " · ఖర్చు కోడ్ అనుసంధానం";
  const open = /^(FY .+) open$/.exec(key);
  if (open) return open[1] + " తెరిచి ఉంది";
  const used = /^Used by (\d+) budget lines? on (.+)$/.exec(key);
  if (used)
    return (
      "బడ్జెట్ వరుసలు: " +
      (used[1] + " on " + used[2])
        .split(" and ")
        .map((part) => part.replace(/^(\d+) on (.+)$/, "$2 $1"))
        .join(", ")
    );
  const waiting = /^Waits until Rev (\d+) is decided$/.exec(key);
  if (waiting) return "Rev " + waiting[1] + " పై నిర్ణయం వచ్చేవరకు ఆగాలి";
  const contract = /^Used by the contract of (.+)$/.exec(key);
  if (contract)
    return "ఒప్పందంలో వాడుతున్నారు: " + contract[1].replaceAll(" and ", ", ");
  const blocked = /^Blocked: (.+)$/.exec(key);
  if (blocked)
    return (
      "ఆగింది: " +
      blocked[1]
        .split(", ")
        .map((reason) => {
          const [, name, rule, code] =
            /^(.+) is (required|not allowed) on (\d+)$/.exec(reason) ?? [];
          const [, own, from] = /^(\d+) starts on (.+)$/.exec(reason) ?? [];
          if (own) return own + " " + fullDate(from) + " నుంచి అమలు";
          if (!name) return reason;
          return (
            code +
            (rule === "required"
              ? " కి " + finLabels[name] + " తప్పనిసరి"
              : " కి " + finLabels[name] + " అనుమతి లేదు")
          );
        })
        .join(", ")
    );
  return finLabels[key] ?? words(lang)(key);
};
export const fullDate = (at) =>
  at
    ? new Date(at).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";
