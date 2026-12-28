import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { languageNames } from "../../../shared/words/say.js";
import { useEffect, useState } from "react";
import { CircleCheck, CircleX } from "lucide-react";
import { ProductName } from "../../platform/ProductName";
import { api } from "../../platform/api/client";
import { fullDate } from "../../../shared/longDate.js";
import { signatureText } from "../../../shared/i18n/locales/te/signatures.js";
import "./signature.css";
// The page behind the code of a paper. It names no amount and no party.
export default function CheckPaper({ code }) {
  const [language, choose] = useState("en"),
    t = signatureText(language),
    [paper, show] = useState(null),
    [error, fail] = useState(null);
  useEffect(() => {
    api("core/signature/check/" + code)
      .then(show)
      .catch(fail);
  }, [code]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return (
    <main className="checkPaper">
      <header>
        <ProductName />
        <DeskTabs>
          {Object.entries(languageNames).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={language === key}
              onClick={() => choose(key)}
            >
              {label}
            </button>
          ))}
        </DeskTabs>
      </header>
      <PageHeader title={t("Check of a paper")} />
      {error && (
        <p role="alert">
          {error.status === 404
            ? t("This code belongs to no paper of the ERP.")
            : error.message}
        </p>
      )}
      {!paper && !error && <p role="status">{t("Loading")}</p>}
      {paper && (
        <>
          <p className="checkAnswer" data-matches={paper.matches}>
            {paper.matches ? <CircleCheck size={24} /> : <CircleX size={24} />}
            <strong>{t(paper.matches ? "Matches" : "Does not match")}</strong>
          </p>
          <p>
            {t(
              paper.matches
                ? "The approved document in the ERP is the same as when it was signed."
                : "The document was changed, sent back or replaced after it was signed.",
            )}
          </p>
          <dl>
            <dt>{t("Number")}</dt>
            <dd>{paper.number}</dd>
            <dt>{t("Revision")}</dt>
            <dd>{paper.revision}</dd>
            <dt>{t("Date")}</dt>
            <dd>{fullDate(paper.date)}</dd>
          </dl>
          {paper.approvals && (
            <>
              <h2>{t("Who approved")}</h2>
              <ul>
                {paper.approvals.map((a) => (
                  <li key={a.at + a.name}>
                    <strong>{a.name}</strong> · {a.designation}
                    {a.forName && " · " + t("for") + " " + a.forName}
                    <small>
                      {t(a.box)} · {fullDate(a.at)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
