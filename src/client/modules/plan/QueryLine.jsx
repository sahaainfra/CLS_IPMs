import { day } from "./home/homeConfig";
// A technical query that holds work: who has it, and by when the answer is due.
// It goes from here when it is closed in Drawings.
export const QueryLine = ({ query: q, t }) => (
  <p className="planQuery">
    <b className="gateWord">
      {[q.reference, t(q.word), q.with, t("Due") + " " + day(q.dueOn)]
        .filter(Boolean)
        .join(" · ")}
    </b>
    {q.link && <a href={"#" + q.link}>{t("Open query")}</a>}
  </p>
);
