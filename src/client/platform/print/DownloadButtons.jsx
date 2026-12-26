import { PrintLanguage } from "../LanguagePicker";
import { reportHeadings, fixedLanguage } from "../../../shared/i18n/print.js";
import { logoUrl } from "./useLetterhead";
import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toPdf } from "./toPdf";
import { toXlsx } from "./toXlsx";
import { downloadRequest, signedReport } from "./signOff";
export async function prepareDownload(report, request) {
  const signed = await signedReport(report, request);
  const doc = fixedLanguage(report)
    ? signed
    : reportHeadings(signed, request.language);
  if (doc.company.logoFileId && request.type === "pdf") {
    const url = await logoUrl(doc.company.logoFileId);
    if (url) {
      const res = await fetch(url);
      if (res.ok) doc.logoBytes = new Uint8Array(await res.arrayBuffer());
    }
  }
  /** @type {Blob & {faults?: object[]}} */
  const blob = request.type === "pdf" ? await toPdf(doc) : toXlsx(doc);
  return { blob, fileName: doc.fileName, faults: blob.faults?.length ?? 0 };
}
export async function saveDownload(report, request) {
  const { blob, fileName, faults } = await prepareDownload(report, request);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return faults;
}
export function DownloadButtons({
  report,
  both = false,
  t = (v) => v,
  formats = ["xlsx", "pdf"],
  onSaved = () => {},
}) {
  const [language, setLanguage] = useState("en");
  const [busy, set] = useState(false),
    [retry, fail] = useState(null),
    [faulty, mark] = useState(false);
  async function download(format) {
    set(true);
    fail(null);
    mark(false);
    let requests;
    try {
      const document = typeof report === "function" ? await report() : report;
      requests = Array.isArray(format)
        ? format
        : (format === "both" ? ["pdf", "xlsx"] : [format]).map((type) => ({
            ...downloadRequest(document, type),
            language,
          }));
      while (requests.length) {
        const request = requests[0];
        if (await saveDownload(document, request)) mark(true);
        onSaved();
        requests.shift();
      }
    } catch {
      fail(requests ?? format);
    } finally {
      set(false);
    }
  }
  return (
    <div className="chips downloads" aria-busy={busy}>
      {!fixedLanguage(report) && (
        <PrintLanguage
          value={language}
          onChange={setLanguage}
          disabled={busy}
        />
      )}
      {both && (
        <button
          disabled={busy}
          className="primary"
          onClick={() => download("both")}
        >
          {t("Download a sample page")}
        </button>
      )}
      {formats.includes("xlsx") && (
        <button disabled={busy} onClick={() => download("xlsx")}>
          <FileSpreadsheet size={18} />
          {t("Excel")}
        </button>
      )}
      {formats.includes("pdf") && (
        <button disabled={busy} onClick={() => download("pdf")}>
          <FileText size={18} />
          {t("PDF")}
        </button>
      )}
      {busy && <span role="status">{t("Preparing files…")}</span>}
      {faulty && <span role="alert">{t("Check this print")}</span>}
      {retry && (
        <button onClick={() => download(retry)}>
          {t("Download failed · Try again")}
        </button>
      )}
    </div>
  );
}
