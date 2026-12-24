import { useServerData } from "../../platform/shell/useNavigation";
import { calendarText } from "./labels";

// The PIN of a project or a site names its state. The server decides again on
// saving. A PIN that is not in the directory, or lies in two states, asks.
export function PinFields({ value, set, Input, language, suffix = "" }) {
  const t = calendarText(language),
    pin = String(value.pin ?? "").trim(),
    whole = /^[1-9]\d{5}$/.test(pin);
  const { data } = useServerData(
    true,
    "core/pincodes/" + (whole ? pin : "100000"),
    "",
    undefined,
    "",
  );
  const found = whole ? (data?.states ?? []) : [];
  const state = value.state || (found.length === 1 ? found[0].code : "");
  const name = data?.all.find((s) => s.code === state)?.name;
  const known = found.length === 1 && found[0].code === state;
  const choices = found.length > 1 ? found : (data?.all ?? []);
  return (
    <>
      <Input
        name={"pin" + suffix}
        label="PIN code"
        value={value.pin}
        set={(v) => set({ pin: v.replace(/\D/g, "").slice(0, 6), state: "" })}
      />
      <Input
        name={"state" + suffix}
        label="State"
        value={state}
        choices={choices.map((s) => [s.code, s.name])}
        set={(v) => set({ state: v })}
      />
      {(name || whole) && data && (
        <small className="pinState">
          {name
            ? t("Calendar") +
              ": " +
              t(name) +
              (known ? " (" + t("from PIN") + " " + pin + ")" : "")
            : found.length > 1
              ? t("This PIN lies in two states. Choose one.")
              : t("This PIN is not in the directory. Choose the state.")}
        </small>
      )}
    </>
  );
}
