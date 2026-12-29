import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { authorityKinds, bookKinds } from "../../../shared/rateSchedules";
import { api } from "../../platform/api/client";
import { inWords } from "./optionWords";
// The sheet that asks for a change. It says who decides before it is sent.
function Ask({ title, data, body, close, done, children, t }) {
  const ref = useRef(null),
    request = useRef(crypto.randomUUID()),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  async function send(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    lock(true);
    fail("");
    try {
      await api("bd/options/changes", {
        method: "POST",
        key: request.current,
        body: { ...body(form), reason: String(form.get("reason")).trim() },
      });
      done();
    } catch (x) {
      // The same request may be sent again only when its answer is not known.
      if (x.status) request.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  const deciders = data.approval
    .map((x) => t(x.label) + " (" + x.people.join(", ") + ")")
    .join(" → ");
  return (
    <dialog
      ref={ref}
      className="kitSheet rateSheet"
      aria-label={title}
      onClose={close}
    >
      <div className="heading">
        <h2>{title}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <form className="sheetContents" onSubmit={send}>
        {children}
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            required
            minLength={5}
            maxLength={300}
            rows={3}
          />
        </label>
        <p className="rateDecides">
          {t("Counts after the approval of")}: {deciders}
        </p>
        {error && <p role="alert">{t(error)}</p>}
        <div className="rateActs">
          <button type="button" onClick={() => ref.current.close()}>
            {t("Cancel")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Send for approval")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
/** @param {any} props */
export function ChangeOption({ sheet: { option: o }, ...rest }) {
  const { t } = rest,
    isSwitch = o.unit === "SWITCH";
  return (
    <Ask
      {...rest}
      title={t(o.label)}
      body={(f) => ({
        kind: "OPTION",
        key: o.key,
        value: isSwitch ? !o.value : Number(f.get("value")),
      })}
    >
      <p className="rateDecides">{t(o.help)}</p>
      <dl className="rateFrom">
        <div>
          <dt>{t("Now")}</dt>
          <dd>{inWords(o, o.value, t)}</dd>
        </div>
        {isSwitch && (
          <div>
            <dt>{t("After approval")}</dt>
            <dd>{inWords(o, !o.value, t)}</dd>
          </div>
        )}
      </dl>
      {!isSwitch && (
        <label>
          {t("After approval")} ({o.unit === "DAYS" ? t("days") : "%"})
          <input
            name="value"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={o.unit === "DAYS" ? 3650 : 100}
            step={1}
            defaultValue={o.value}
          />
        </label>
      )}
    </Ask>
  );
}
/** @param {any} props */
export function AddMaster({ sheet: { add }, ...rest }) {
  const { data, t } = rest,
    [kind, choose] = useState("STATE"),
    authority = add === "AUTHORITY";
  const text = (f, name) => String(f.get(name) ?? "").trim();
  return (
    <Ask
      {...rest}
      title={t(authority ? "Add authority" : "Add discipline")}
      body={(f) => ({
        kind: add,
        isNew: true,
        value: {
          code: text(f, "code").toUpperCase(),
          name: text(f, "name"),
          ...(authority && {
            kind,
            ...(kind === "STATE" && { state: text(f, "state") }),
            note: text(f, "note"),
            bookKinds: f.getAll("bookKinds"),
          }),
        },
      })}
    >
      {authority && (
        <div className="ratePair">
          <label>
            {t("Kind")}
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {Object.entries(authorityKinds).map(([code, name]) => (
                <option key={code} value={code}>
                  {t(name)}
                </option>
              ))}
            </select>
          </label>
          {kind === "STATE" && (
            <label>
              {t("State")}
              <select name="state" required defaultValue="">
                <option value="" disabled>
                  {t("Choose")}
                </option>
                {data.states.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <label>
        {t("Short code")}
        <input
          name="code"
          required
          minLength={2}
          maxLength={16}
          pattern="[A-Za-z0-9]{2,16}"
          autoCapitalize="characters"
          placeholder={authority ? "PWD" : "WATER"}
        />
      </label>
      <label>
        {t("Name")}
        <input name="name" required minLength={2} maxLength={80} />
      </label>
      {authority && (
        <>
          <fieldset className="rateKinds">
            <legend>{t("Books it publishes")}</legend>
            {Object.entries(bookKinds).map(([code, name]) => (
              <label key={code}>
                <input
                  type="checkbox"
                  name="bookKinds"
                  value={code}
                  defaultChecked={code === "SOR"}
                />
                {t(name)}
              </label>
            ))}
          </fieldset>
          <label>
            {t("Where we get the books")} ({t("optional")})
            <input name="note" maxLength={200} />
          </label>
        </>
      )}
    </Ask>
  );
}
