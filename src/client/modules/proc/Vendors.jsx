import { useState } from "react";
import { vendorsPath } from "../../../shared/procurement";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeliveryRecord } from "./DeliveryRecord";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell, tones, useSend } from "./parts";
import { procText } from "./words";
import "../fin/finance.css";
import "./proc.css";
// Which vendors may be asked for a price, by item category.
export default function Vendors({ actor, route, go, scope }) {
  const t = procText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0);
  const { data, error } = useServerData(
    true,
    "proc/vendor-list",
    "",
    route.id ? { categoryId: route.id } : {},
    String(version),
    true,
  );
  const title = t("Approved vendors"),
    open = (id) => go(vendorsPath, "All", id, scope);
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const category = data.categories.find((c) => c.code === data.category),
    groups = [...new Set(data.categories.map((c) => c.group))].sort();
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={phone && category ? category.name : title}
        parent={t("Procurement")}
        back={() => (phone && category ? open("") : go("/proc"))}
      />
      <div className="procSplit">
        {(!phone || !category) && (
          <nav className="panel procTree" aria-label={t("Item category")}>
            {groups.map((group) => (
              <section key={group}>
                <h2>{t(group || "Other")}</h2>
                {data.categories
                  .filter((c) => c.group === group)
                  .map((c) => (
                    <button
                      key={c.code}
                      type="button"

                      aria-current={c.code === data.category || undefined}
                      onClick={() => open(c.code)}
                    >
                      <span>{c.name}</span>
                      <small>{c.vendors}</small>
                    </button>
                  ))}
              </section>
            ))}
          </nav>
        )}
        {category ? (
          <Category
            key={data.version}
            {...{ data, category, phone, t }}
            done={() => refresh((n) => n + 1)}
          />
        ) : (
          !phone && (
            <p className="panel padBox">{t("Choose an item category")}</p>
          )
        )}
      </div>
    </div>
  );
}
function Category({ data, category, phone, t, done }) {
  const { busy, send, error } = useSend("proc/vendor-list", t),
    [adding, add] = useState(false);
  const keep = data.vendors.map((v) => ({
    vendorId: v.id,
    validTo: v.validTo,
    termCode: v.termCode,
  }));
  const save = (vendors) =>
    send("/" + category.code, "PUT", { version: data.version, vendors }, done);
  const words = (v) => (
    <span className={"status " + (tones[v.state] ?? "")}>{t(v.label)}</span>
  );
  const remove = (v) =>
    data.canEdit && (
      <button
        type="button"
        disabled={busy}
        aria-label={t("Remove") + " " + v.name}
        onClick={() => save(keep.filter((k) => k.vendorId !== v.id))}
      >
        {t("Remove")}
      </button>
    );
  return (
    <div className="procForm">
      {!data.vendors.length ? (
        <p className="panel padBox">{t("No approved vendors yet")}</p>
      ) : phone ? (
        <ul className="panel procCards">
          {data.vendors.map((v) => (
            <li key={v.id}>
              <div>
                <b>{v.name}</b>
                {words(v)}
              </div>
              {v.hold && <small>{t(v.hold)}</small>}
              <DeliveryRecord vendorId={v.id} t={t} />
              <div>
                <small>
                  {t("Valid to")} {v.validTo ? fullDate(v.validTo) : "—"} ·{" "}
                  {t("Last order")} {v.lastOrder ? fullDate(v.lastOrder) : "—"}
                </small>
                {remove(v)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel finRates procLines">
          <table>
            <thead>
              <tr>
                {["Vendor", "Status", "Valid to", "Last order", "Credit"].map(
                  (label) => (
                    <th key={label} scope="col">
                      {t(label)}
                    </th>
                  ),
                )}
                {data.canEdit && <th aria-label={t("Action")} />}
              </tr>
            </thead>
            <tbody>
              {data.vendors.map((v) => (
                <tr key={v.id}>
                  <th scope="row">
                    {v.name}
                    {v.hold && <small>{t(v.hold)}</small>}
                    <DeliveryRecord vendorId={v.id} t={t} />
                  </th>
                  <td>{words(v)}</td>
                  <td className="procDate">
                    {v.validTo ? fullDate(v.validTo) : "—"}
                  </td>
                  <td className="procDate">
                    {v.lastOrder ? fullDate(v.lastOrder) : "—"}
                  </td>
                  <td>
                    {v.creditDays === null
                      ? "—"
                      : v.creditDays + " " + t("days")}
                  </td>
                  {data.canEdit && <td>{remove(v)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {error}
      {data.canEdit &&
        (adding ? (
          <form
            className="panel padBox fields finForm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget));
              save([
                ...keep,
                {
                  vendorId: f.vendor,
                  validTo: f.validTo || null,
                  termCode: f.term,
                },
              ]);
            }}
          >
            <label>
              {t("Vendor")}
              <select name="vendor" required>
                {data.others.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.hold && " · " + t("On hold")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Valid to")}
              <input type="date" name="validTo" />
            </label>
            <label>
              {t("Usual payment term")}
              <select name="term">
                <option value="">{t("Not set")}</option>
                {data.terms.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="wide finButtons">
              <button type="button" onClick={() => add(false)}>
                {t("Cancel")}
              </button>
              <button className="primary" disabled={busy}>
                {t("Add")}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <button type="button" className="primary" onClick={() => add(true)}>
              {t("Add a vendor")}
            </button>
          </div>
        ))}
    </div>
  );
}
