import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PaperPreview } from "../../platform/print/PaperPreview";
import { paperPages } from "../../platform/print/paperFiles";
import {
  choiceLabels,
  choices,
  formatType,
  modules,
} from "../../../shared/print/formats.js";
import { printText } from "../../../shared/i18n/print.js";
import { fullDate } from "../../../shared/longDate.js";
import "../../platform/print/paper.css";
// A small picture of each choice: where the lines and the boxes stand.
const lines = (x, y, w, n, gap = 5) =>
  Array.from({ length: n }, (_, i) => `M${x} ${y + i * gap}h${w}`).join("");
const pictures = {
  "style:boxes":
    "M4 4h32v8h-32zM4 14h32v20h-32zM4 20h32M4 26h32M16 14v20M4 38h15v9h-15zM21 38h15v9h-15z",
  "style:light": lines(4, 6, 32, 9),
  "style:compact": "M4 4h32v4h-32z" + lines(4, 12, 32, 12, 3),
  "termsPlace:annexure":
    "M3 4h22v32h-22zM15 16h22v32h-22z" + lines(18, 21, 16, 5),
  "termsPlace:same-page": "M5 4h30v44h-30zM5 24h30" + lines(8, 29, 24, 4),
  "termsColumns:2": lines(4, 6, 14, 9) + lines(22, 6, 14, 9),
  "termsColumns:1": lines(4, 6, 32, 9),
  "signaturesAt:order": "M3 4h22v32h-22zM6 27h16v6h-16zM15 40h22v8h-22z",
  "signaturesAt:end": "M3 4h22v16h-22zM15 16h22v32h-22zM18 39h16v6h-16z",
  "signPerRow:4": "M2 20h9v12h-9zM11 20h9v12h-9zM20 20h9v12h-9zM29 20h9v12h-9z",
  "signPerRow:3": "M2 20h12v12h-12zM14 20h12v12h-12zM26 20h12v12h-12z",
  "signature:image": "M4 34h32M6 28q5 -14 9 -4t8 -2t9 4M4 40h20",
  "signature:name": "M4 34h32M4 40h20",
  "signature:pen": "M4 40h32M12 32l14 -18l5 4l-14 18l-6 2z",
  "signature:dsc": "M8 12h24v16h-24zM16 28v12l4 -4l4 4v-12",
  "signature:esign": "M8 12h24v24h-24zM12 26l5 5l11 -12",
  "secondLanguage:none": lines(6, 14, 28, 1),
  "secondLanguage:te": lines(6, 14, 28, 1) + lines(6, 20, 20, 1),
  "secondLanguage:hi": lines(6, 14, 28, 1) + lines(6, 20, 20, 1),
};
function Choices({ layout, change, t, disabled }) {
  return Object.entries(choices).map(([key, words]) => (
    <fieldset className="paperChoice" key={key}>
      <legend>{t(choiceLabels[key])}</legend>
      <div className="chips pictureButtons">
        {/* The default stands first, though JavaScript sorts the numbers. */}
        {Object.keys(words)
          .sort((a, b) => (+b || 0) - (+a || 0))
          .map((value) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              aria-pressed={String(layout[key]) === value}
              onClick={() => change(key, value)}
            >
              <svg viewBox="0 0 40 52" aria-hidden="true">
                {key === "mono" ? (
                  <rect
                    x="5"
                    y="8"
                    width="30"
                    height="34"
                    fill={value === "true" ? "#d4d4d4" : "#dcebfa"}
                    stroke="currentColor"
                  />
                ) : (
                  <path
                    d={pictures[key + ":" + value]}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                )}
              </svg>
              {t(words[value])}
            </button>
          ))}
      </div>
    </fieldset>
  ));
}
function Sample({ id, layout, t }) {
  const [paper, show] = useState(null),
    [error, fail] = useState(null),
    asked = JSON.stringify([id, layout]);
  useEffect(() => {
    let live = true;
    paperPages(
      "core/document-formats/" + encodeURIComponent(id) + "/sample",
      layout,
    )
      .then((data) => {
        if (!live) return;
        show(data);
        fail(null);
      })
      .catch((e) => live && fail(e));
    return () => {
      live = false;
    };
  }, [asked]);
  if (error) return <ApiState error={error} t={t} />;
  return paper ? (
    <PaperPreview paper={paper} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
}
function Format({ format: f, canEdit, t, language, back, reload }) {
  const waiting = f.pending,
    [layout, set] = useState(waiting?.layout ?? f.layout),
    [reason, write] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  const changed = Object.keys(choices).some(
    (k) => String(layout[k]) !== String(f.layout[k]),
  );
  async function send() {
    lock(true);
    fail("");
    key.current ||= crypto.randomUUID();
    try {
      await api(
        "core/document-formats/" + encodeURIComponent(f.id) + "/revisions",
        { method: "POST", body: { layout, reason }, key: key.current },
      );
      reload();
    } catch (e) {
      if (e.status) key.current = "";
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <div className="paperTools">
        <button type="button" onClick={back} aria-label={t("Back")}>
          <ArrowLeft size={16} />
        </button>
        <h2>{t(f.title)}</h2>
        <small>
          {f.formatNo} · {t("R")}{f.revision} · {fullDate(f.revisedOn)}
        </small>
      </div>
      <div className="formatOpen">
        <div className="formatChoices">
          <Choices
            layout={layout}
            t={t}
            disabled={!canEdit || !!waiting}
            change={(k, v) => set((old) => ({ ...old, [k]: v }))}
          />
          {waiting ? (
            <>
              <p>
                {t("R")}{waiting.revision} · {waiting.reason}
              </p>
              <ApprovalProtocol
                docType={formatType}
                docId={waiting.id}
                language={language}
                onChange={reload}
              />
            </>
          ) : (
            canEdit && (
              <>
                <label>
                  {t("Reason for the change")}
                  <textarea
                    value={reason}
                    maxLength={500}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                {error && <p role="alert">{t(error)}</p>}
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !changed || reason.trim().length < 5}
                  onClick={send}
                >
                  {t("Send for approval")}
                </button>
              </>
            )
          )}
          <details>
            <summary>{t("Revisions")}</summary>
            <ul>
              {f.history.map((r) => (
                <li key={r.revision}>
                  {t("R")}{r.revision} · {fullDate(r.revisedOn)} ·{" "}
                  {t(r.state === "ACTIVE" ? "In use" : "Superseded")}
                  {r.approvedBy && " · " + r.approvedBy}
                  {r.reason && <p>{t(r.reason)}</p>}
                </li>
              ))}
            </ul>
          </details>
        </div>
        <Sample id={waiting?.id ?? f.id} layout={waiting ? {} : layout} t={t} />
      </div>
    </>
  );
}
// The layout of every paper that has no choice of its own.
function CompanyDefault({ company, version, today, t, reload }) {
  const [layout, set] = useState(company),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function save() {
    lock(true);
    fail("");
    try {
      await api("core/print-settings", {
        method: "PUT",
        body: { layout, effectiveFrom: today, version },
      });
      reload();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary>{t("Company default layout")}</summary>
      <div className="formatChoices">
        <Choices
          layout={layout}
          t={t}
          disabled={false}
          change={(k, v) => set((old) => ({ ...old, [k]: v }))}
        />
        {error && <p role="alert">{t(error)}</p>}
        <button
          type="button"
          className="primary"
          disabled={busy || JSON.stringify(layout) === JSON.stringify(company)}
          onClick={save}
        >
          {t("Save")}
        </button>
      </div>
    </details>
  );
}
export function PaperFormats({ settings, t: words, language }) {
  const t = printText(language, words);
  const [module, choose] = useState("PUR"),
    [openNo, open] = useState(""),
    [attempt, again] = useState(0);
  const reload = () => again((n) => n + 1);
  const { data, error } = useServerData(
    true,
    "core/document-formats",
    "",
    undefined,
    String(attempt),
    true,
  );
  // A person without the right, or a company without the register, has no part here.
  if (error && [403, 404].includes(error.status)) return null;
  if (!data)
    return (
      <section className="panel padBox paperFormats">
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </section>
    );
  const format = data.formats.find((f) => f.formatNo === openNo);
  return (
    <section className="panel padBox paperFormats">
      {format ? (
        <Format
          key={[format.id, format.pending?.id].join()}
          {...{ format, t, language, reload }}
          canEdit={data.canEdit}
          back={() => open("")}
        />
      ) : (
        <>
          <h2>{t("Papers and formats")}</h2>
          <DeskTabs>
            {Object.entries(modules).map(([code, m]) => (
              <button
                key={code}
                type="button"
                aria-pressed={module === code}
                onClick={() => choose(code)}
              >
                {t(m.label)}
              </button>
            ))}
          </DeskTabs>
          <ul className="formatList">
            {data.formats
              .filter((f) => f.module === module)
              .map((f) => (
                <li key={f.formatNo} className="formatRow">
                  <b>{t(f.title)}</b>
                  <span>
                    {f.formatNo}
                    {f.pending && " · " + t("Needs approval")}
                  </span>
                  <span className="formatExtra">{t("R")}{f.revision}</span>
                  <span className="formatExtra">
                    {t(choices.style[f.layout.style])}
                  </span>
                  <button
                    type="button"
                    aria-label={t("Preview") + " · " + t(f.title)}
                    onClick={() => open(f.formatNo)}
                  >
                    {t("Preview")}
                  </button>
                </li>
              ))}
          </ul>
          {settings.canManage && (
            <CompanyDefault
              key={JSON.stringify(data.company)}
              company={data.company}
              version={settings.version}
              today={settings.today}
              t={t}
              reload={reload}
            />
          )}
        </>
      )}
    </section>
  );
}
