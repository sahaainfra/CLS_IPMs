import { useState } from "react";
export function LocalForm({ fields, initial, save, label = "Save changes" }) {
  const [notice, set] = useState("");
  return (
    <form
      className="panel padBox fields"
      onChange={() => set("")}
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        if (
          Object.values(data).some((v) => !String(v).trim() && String(v).length)
        )
          return set("Remove spaces or enter a value.");
        try {
          save(data);
          set("Saved in this browser");
        } catch {
          set("Storage unavailable. Try again.");
        }
      }}
    >
      {Object.entries(fields).map(([key, title], i) => (
        <label key={key}>
          {title}
          <input
            name={key}
            defaultValue={initial[key]}
            required={!i}
            maxLength={key === "logo" ? 2 : 100}
          />
        </label>
      ))}
      <button className="primary">{label}</button>
      <p role="status">{notice}</p>
    </form>
  );
}
