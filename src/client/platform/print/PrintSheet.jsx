import { DeskTabs } from "../workdesk/DeskParts";
import { PrintLanguage } from "../LanguagePicker";
import { useEffect, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { PaperPreview } from "./PaperPreview";
import { paperFile, paperPages, saveBlob } from "./paperFiles";
import { printText } from "../../../shared/i18n/print.js";
import "./paper.css";
// Preview, copies, colour, download and share of one paper of the server.
// `extra` is what else the paper is asked with, such as a revision. A `plain`
// paper has one look, so nothing is asked about the printer.
export function PrintSheet({
  path,
  fileName,
  t: words,
  language,
  close,
  extra = undefined,
  plain = false,
}) {
  const t = printText(language, words);
  const ref = useRef(null),
    [paper, show] = useState(null),
    [outputLanguage, setLanguage] = useState(undefined),
    [copies, choose] = useState(null),
    [mono, setMono] = useState(undefined),
    [error, fail] = useState(""),
    [busy, set] = useState(false),
    [attempt, again] = useState(0);
  const query = {
    ...extra,
    language: outputLanguage,
    copies: copies?.join(","),
    mono,
  };
  const asked = JSON.stringify([path, query, attempt]);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    paperPages(path, query)
      .then((data) => {
        if (!live) return;
        show(data);
        fail("");
      })
      .catch((e) => live && fail(e.message));
    return () => {
      live = false;
    };
  }, [asked]);
  async function get(use) {
    set(true);
    fail("");
    try {
      await use(await paperFile(path, query));
    } catch (e) {
      // The person closed the share window.
      if (e.name !== "AbortError") fail(e.message);
    } finally {
      set(false);
    }
  }
  const marks = paper?.copyMarks ?? [],
    picked = copies ?? marks.map((_, i) => i),
    faulty = paper?.faults > 0;
  return (
    <dialog
      ref={ref}
      className="kitSheet printSheet"
      aria-label={t("Print")}
      onClose={close}
    >
      <div className="heading">
        <h2>{t("Print")}</h2>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={() => ref.current.close()}
        >
          <X size={18} />
        </button>
      </div>
      <div className="sheetContents">
        {paper?.canChooseLanguage && (
          <PrintLanguage
            value={outputLanguage ?? "en"}
            onChange={setLanguage}
            disabled={busy}
          />
        )}
        {marks.length > 1 && (
          <fieldset className="paperChoice">
            <legend>{t("Copies")}</legend>
            <DeskTabs>
              {marks.map((m, i) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={picked.includes(i)}
                  // One copy stays chosen.
                  disabled={picked.length === 1 && picked.includes(i)}
                  onClick={() =>
                    choose(
                      marks
                        .map((_, n) => n)
                        .filter((n) => picked.includes(n) !== (n === i)),
                    )
                  }
                >
                  {t(m)}
                </button>
              ))}
            </DeskTabs>
          </fieldset>
        )}
        {!plain && (
          <fieldset className="paperChoice">
            <legend>{t("Printer")}</legend>
            <DeskTabs>
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={(mono ?? false) === v}
                  onClick={() => setMono(v)}
                >
                  {t(v ? "Black and white" : "Colour")}
                </button>
              ))}
            </DeskTabs>
          </fieldset>
        )}
        {faulty && (
          <p role="alert" className="paperCheck">
            <b>{t("Check this print")}</b> ·{" "}
            {t("A text on it may be cut. Make it again before it is sent.")}
          </p>
        )}
        {error && <p role="alert">{t(error)}</p>}
        {paper ? (
          <PaperPreview paper={paper} t={t} />
        ) : (
          !error && <p role="status">{t("Loading")}</p>
        )}
        <div className="paperActions">
          {(error || faulty) && (
            <button type="button" onClick={() => again((n) => n + 1)}>
              {t("Make it again")}
            </button>
          )}
          {!faulty && typeof navigator.canShare === "function" && (
            <button
              type="button"
              disabled={busy || !paper}
              onClick={() =>
                get(async ({ blob, faults }) => {
                  if (faults) throw Error("Check this print");
                  const files = [
                    new File([blob], fileName, { type: "application/pdf" }),
                  ];
                  if (!navigator.canShare({ files }))
                    throw Error("This device cannot share a file");
                  await navigator.share({ files, title: fileName });
                })
              }
            >
              <Share2 size={16} />
              {t("Share")}
            </button>
          )}
          <button
            type="button"
            className="primary"
            disabled={busy || !paper}
            onClick={() => get(({ blob }) => saveBlob(blob, fileName))}
          >
            <Download size={16} />
            {t("Download")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
