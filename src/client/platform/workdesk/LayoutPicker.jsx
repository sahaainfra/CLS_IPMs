import { useId } from "react";

export function LayoutPicker({ comfortable, update, t, error }) {
  const name = useId();
  const message = error?.fields?.density || error?.fields?.textSize;
  return (
    <fieldset
      className="layoutPicker"
      aria-describedby={message ? name : undefined}
    >
      <legend>{t("Layout")}</legend>
      {["compact", "comfortable"].map((value, index) => (
        <label key={value}>
          <input
            type="radio"
            name={name}
            value={value}
            checked={comfortable === Boolean(index)}
            onChange={(e) =>
              update({ density: e.target.value, textSize: "normal" })
            }
          />
          {t(index ? "Comfortable" : "Compact")}
          <span className="rowSample" aria-hidden="true" />
        </label>
      ))}
      {message && (
        <small role="alert" id={name}>
          {t(message)}
        </small>
      )}
    </fieldset>
  );
}
