import { useEffect, useState } from "react";
import { CircleCheck, FileText } from "lucide-react";
import { languageNames, say } from "../../../shared/words/say.js";
import { fullDate } from "../../../shared/longDate.js";
import { ProductName } from "../../platform/ProductName";
import { api } from "../../platform/api/client";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { cash } from "../../../shared/rupees.js";
import { quantity } from "./words";
import "./terms.css";
// The vendor's own page. It opens from the message on the vendor's telephone,
// without a login, and only here the terms of an order are accepted.
export default function VendorOrder({ secret }) {
  const [language, choose] = useState("en"),
    t = (key, values = {}) => say(language, key, values),
    [order, show] = useState(null),
    [error, fail] = useState(null),
    [busy, lock] = useState(false),
    [ticked, tick] = useState(false),
    [name, write] = useState("");
  const path = "proc/vendor-link/" + secret;
  useEffect(() => {
    api("proc/vendor-link/" + secret)
      .then(show)
      .catch(fail);
  }, [secret]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  async function send(action, body) {
    lock(true);
    fail(null);
    try {
      show(await api(path + "/" + action, { method: "POST", body }));
    } catch (e) {
      fail(e);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="frame">
      <main className="content vendorOrder">
        <header>
          <ProductName />
          <DeskTabs label={t("Language")}>
            {Object.entries(languageNames).map(([key, label]) => (
              <button
                key={key}
                type="button"
                lang={key}
                aria-pressed={language === key}
                onClick={() => choose(key)}
              >
                {label}
              </button>
            ))}
          </DeskTabs>
        </header>
        <PageHeader
          title={order?.number ?? t("Purchase order")}
          glyph={<FileText size={20} aria-hidden="true" />}
          t={t}
        />
        {error && <p role="alert">{t(error.message)}</p>}
        {!order && !error && <p role="status">{t("Loading")}</p>}
        {order && (
          <div className="termsPage">
            <div className="termsCard">
              <div className="termsPair">
                <span>{t("Buyer")}</span>
                <b>{order.company}</b>
              </div>
              <div className="termsPair">
                <span>{t("Vendor")}</span>
                <b>{order.vendor}</b>
              </div>
              <div className="termsPair">
                <span>{t("Project")}</span>
                <b>{order.project}</b>
              </div>
              <div className="termsPair">
                <span>{t("Order date")}</span>
                <b>
                  {fullDate(order.orderedOn)}
                  {order.revision > 0 &&
                    " · " + t("Rev") + " " + order.revision}
                </b>
              </div>
              {order.lines.map((l) => (
                <div className="termsPair" key={l.id}>
                  <span>
                    {l.item}
                    <small>{quantity(l.quantityMilli, l.unit)}</small>
                  </span>
                  <b>{cash(l.amountPaise)}</b>
                </div>
              ))}
              <div className="termsPair">
                <span>{t("Total with GST")}</span>
                <b>{cash(order.totalPaise)}</b>
              </div>
            </div>
            <h2>{t("Terms and conditions")}</h2>
            <div className="termsCard">
              {order.groups.map((g) => (
                <DeskSection
                  key={g.no}
                  icon={FileText}
                  title={g.no + ". " + t(g.title)}
                  count={g.clauses.length}
                >
                  <ul className="termsList">
                    {g.clauses.map((c) => (
                      <li className="termsClause" key={c.no}>
                        <span className="termsNo">{c.no}</span>
                        <div className="termsText">
                          <b>{c.title}</b>
                          <p>{c.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              ))}
            </div>
            <div className="termsCard termsPadded" aria-live="polite">
              {order.accepted ? (
                <>
                  <p className="termsDone">
                    <CircleCheck size={18} aria-hidden="true" />
                    <span>
                      <b>{t("Terms accepted")}</b>
                      <small>
                        {order.accepted.name} · {fullDate(order.accepted.at)}
                      </small>
                    </span>
                  </p>
                  {order.acknowledgedAt ? (
                    <p className="termsDone">
                      <CircleCheck size={18} aria-hidden="true" />
                      <span>
                        <b>{t("Order acknowledged")}</b>
                        <small>{fullDate(order.acknowledgedAt)}</small>
                      </span>
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => send("acknowledge", {})}
                    >
                      {t("Acknowledge the order")}
                    </button>
                  )}
                </>
              ) : (
                <form
                  className="termsForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send("accept-terms", { accept: ticked, name });
                  }}
                >
                  <label className="termsTick">
                    <input
                      type="checkbox"
                      required
                      checked={ticked}
                      onChange={(e) => tick(e.target.checked)}
                    />
                    <span>
                      {t("We accept the terms and conditions of this order")}
                    </span>
                  </label>
                  <label>
                    {t("Your name")}
                    <input
                      required
                      minLength={3}
                      maxLength={100}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={busy || !ticked || name.trim().length < 3}
                  >
                    {t("Accept the terms")}
                  </button>
                  <small>
                    {t(
                      "After this you can acknowledge the order. The time, the name and the internet address are kept.",
                    )}
                  </small>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
