// The two forms of the induction: the words with their questions, and the answers
// of one worker with the signature or the thumb mark.
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { inductionBlocks } from "../../../shared/hseWorkers";
import { languageNames } from "../../../shared/words/say";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { Overlay } from "../../platform/shell/ShellParts";
import { Pad } from "../core/MySignature";
import { useSend } from "../qa/testParts";
import { Film, LanguageTabs, Told } from "./Induction";
const languages = Object.keys(languageNames),
  blank = () => Object.fromEntries(languages.map((l) => [l, ""])),
  question = () => ({ text: blank(), options: [blank(), blank()], answer: 0 });
const start = (c) =>
  c
    ? { texts: c.texts, questions: c.questions, passPercent: c.passPercent, validDays: c.validDays }
    : {
        texts: Object.fromEntries(
          languages.map((l) => [l, Object.fromEntries(Object.keys(inductionBlocks).map((k) => [k, ""]))]),
        ),
        questions: [question()],
        passPercent: "",
        validDays: "",
      };
// One language at a time. Saving asks for all three.
export function ContentForm({ project, content, close, done, t }) {
  const [x, set] = useState(() => start(content)),
    [language, choose] = useState("en"),
    { busy, run, error } = useSend(t),
    ask = (i, more) => set({ ...x, questions: x.questions.map((q, n) => (n === i ? { ...q, ...more } : q)) }),
    inOwn = (old, value) => ({ ...old, [language]: value }),
    { questions } = x;
  return (
    <Overlay title={t("What is told here")} close={close} t={t}>
      <LanguageTabs {...{ language, choose, t }} />
      <form
        className="siteForm qaForm qaWide"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run(
            (send) =>
              send(
                "hse/induction",
                {
                  projectId: project,
                  ...x,
                  passPercent: Number(x.passPercent),
                  validDays: Number(x.validDays),
                  ...(content && { version: content.version }),
                },
                { method: "PUT" },
              ),
            done,
          );
        }}
      >
        <p>{t("Plain words that a new worker understands, in each of the three languages.")}</p>
        {Object.entries(inductionBlocks).map(([k, title]) => (
          <label key={k}>
            {t(title)}
            <textarea
              lang={language}
              name={k}
              maxLength={1500}
              value={x.texts[language][k]}
              onChange={(e) =>
                set({ ...x, texts: { ...x.texts, [language]: { ...x.texts[language], [k]: e.target.value } } })
              }
            />
          </label>
        ))}
        {questions.map((q, i) => (
          <fieldset key={i} className="hseQuestion">
            <legend>
              {t("Question")} {i + 1}
            </legend>
            <input
              lang={language}
              aria-label={t("Question") + " " + (i + 1)}
              maxLength={300}
              value={q.text[language]}
              onChange={(e) => ask(i, { text: inOwn(q.text, e.target.value) })}
            />
            <small>{t("Mark the right answer")}</small>
            {q.options.map((o, n) => (
              <span key={n} className="hseOption">
                <input
                  type="radio"
                  name={"right-" + i}
                  aria-label={t("Right answer") + " " + (n + 1)}
                  checked={q.answer === n}
                  onChange={() => ask(i, { answer: n })}
                />
                <input
                  lang={language}
                  aria-label={t("Answer") + " " + (n + 1)}
                  maxLength={200}
                  value={o[language]}
                  onChange={(e) =>
                    ask(i, { options: q.options.map((old, m) => (m === n ? inOwn(old, e.target.value) : old)) })
                  }
                />
              </span>
            ))}
            <span className="siteButtons">
              {q.options.length < 4 && (
                <button type="button" onClick={() => ask(i, { options: [...q.options, blank()] })}>
                  <Plus size={15} aria-hidden="true" />
                  {t("Answer")}
                </button>
              )}
              {questions.length > 1 && (
                <button type="button" onClick={() => set({ ...x, questions: questions.filter((_, n) => n !== i) })}>
                  <Trash2 size={15} aria-hidden="true" />
                  {t("Remove the question")}
                </button>
              )}
            </span>
          </fieldset>
        ))}
        {questions.length < 20 && (
          <span className="siteButtons">
            <button type="button" onClick={() => set({ ...x, questions: [...questions, question()] })}>
              <Plus size={15} aria-hidden="true" />
              {t("Add a question")}
            </button>
          </span>
        )}
        <div className="sitePair">
          {[
            ["passPercent", "Pass mark, %", 100],
            ["validDays", "Counts for days", 1826],
          ].map(([k, label, most]) => (
            <label key={k}>
              {t(label)}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={most}
                value={x[k]}
                onChange={(e) => set({ ...x, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// The picture of the pad as a file.
function pictureFile(data) {
  const bytes = Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0));
  return new File([bytes], "signature.jpg", { type: "image/jpeg" });
}
// The phone goes to the worker: the words in the own language, the questions, the
// signature or the thumb mark drawn on the screen.
export function ResultForm({ actor, session, worker, content, close, done, t }) {
  const [language, choose] = useState(actor.language),
    [answers, mark] = useState({}),
    [signature, sign] = useState(""),
    { busy, run, error } = useSend(t),
    all = content.questions.every((_, i) => answers[i] !== undefined);
  return (
    <Overlay title={[worker.code, worker.name].filter(Boolean).join(" · ")} close={close} t={t}>
      <LanguageTabs {...{ language, choose, t }} />
      <Told {...{ content, language, t }} />
      <Film {...{ content, t }} />
      <form
        className="siteForm qaForm"
        onSubmit={(e) => {
          e.preventDefault();
          run(async (send) => {
            const { id } = await sendFile({
              file: pictureFile(signature),
              owner: ownerKey(actor),
              key: crypto.randomUUID(),
              facts: { projectId: session.projectId, purpose: "OTHER" },
            });
            return send(`hse/induction-sessions/${session.id}/result`, {
              workerId: worker.workerId,
              language,
              answers: content.questions.map((_, i) => answers[i]),
              signatureFileId: id,
            });
          }, done);
        }}
      >
        {content.questions.map((q, i) => (
          <fieldset key={i} className="hseQuestion" lang={language} data-question={i}>
            <legend>{q.text[language]}</legend>
            {q.options.map((o, n) => (
              <label key={n} className="hseOption">
                <input
                  type="radio"
                  name={"q" + i}
                  required
                  checked={answers[i] === n}
                  onChange={() => mark({ ...answers, [i]: n })}
                />
                {o[language]}
              </label>
            ))}
          </fieldset>
        ))}
        <div className="hseSign">
          <b>{t("Signature or thumb mark")}</b>
          <Pad t={t} change={sign} />
        </div>
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !signature || !all}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
