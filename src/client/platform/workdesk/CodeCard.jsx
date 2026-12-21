import { useState, useEffect } from "react";
import { RefreshCw, Hash } from "lucide-react";
import { previewCode } from "../../modules/core/numbering";
import { numberingLabels } from "../../modules/core/numberingLabels";
import "./codeCard.css";

export function CodeCard({
  series,
  projectId = "",
  language = "en",
  options = [],
}) {
  const [selected, select] = useState(series);
  const current = options.includes(selected) ? selected : series;
  return (
    <Preview
      key={JSON.stringify([projectId, current])}
      series={current}
      {...{ language, options, projectId, select }}
    />
  );
}
function Preview({ series, language, options, projectId, select }) {
  const t = numberingLabels[language] ?? numberingLabels.en;
  const [result, setResult] = useState(null),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    previewCode(series, projectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true });
      });
    return () => controller.abort();
  }, [series, projectId, attempt]);
  const label = (key) =>
    (t[key.split(":")[0]] ?? t.series) + " · " + key.split(":").at(-1);
  return (
    <section className="codeCard panel padBox" aria-label={t.series}>
      <div className="codeToolbar">
        <Hash size={20} aria-hidden="true" />
        {options.length > 1 ? (
          <select
            aria-label={t.series}
            value={series}
            onChange={(e) => select(e.target.value)}
          >
            {options.map((key) => (
              <option key={key} value={key}>
                {label(key)}
              </option>
            ))}
          </select>
        ) : (
          <strong>{label(series)}</strong>
        )}
        <button
          type="button"
          disabled={!result}
          title={t.refresh}
          aria-label={result?.error ? t.retry : t.refresh}
          onClick={() => {
            setResult(null);
            retry((i) => i + 1);
          }}
        >
          <RefreshCw size={18} />
          {result?.error && t.retry}
        </button>
      </div>
      <div role="status" aria-live="polite">
        {!result ? (
          t.loading
        ) : result.error ? (
          t.error
        ) : (
          <>
            <div>
              {t.next} <strong>{result.next}</strong> <span>{t.when}</span>
            </div>
            <small>{t.note}</small>
          </>
        )}
      </div>
    </section>
  );
}
