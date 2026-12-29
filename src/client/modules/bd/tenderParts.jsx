import { ChevronRight } from "lucide-react";
import { paperStates, stageWords } from "../../../shared/tenders";
import { DeskSection } from "../../platform/workdesk/DeskParts";
// Parts that the pages of a tender share. A state is a word with a colour.
const tones = {
  WON: "good",
  APPROVED: "good",
  LOST: "bad",
  REJECTED: "bad",
  NO_BID: "quiet",
  CANCELLED: "quiet",
  DRAFT: "quiet",
  WITHDRAWN: "quiet",
};
export const Word = ({ tone = "", children }) => (
  <span className={["rateState", tone].filter(Boolean).join(" ")}>
    {children}
  </span>
);
export const StageWord = ({ stage, t }) => (
  <Word tone={tones[stage]}>{t(stageWords[stage])}</Word>
);
export const StateWord = ({ state, t }) => (
  <Word tone={tones[state]}>{t(paperStates[state])}</Word>
);
export const Card = ({
  name,
  title,
  icon,
  count = null,
  initial = true,
  children,
}) => (
  <section className="rateCard" data-card={name}>
    <DeskSection title={title} icon={icon} count={count} initial={initial}>
      {children}
    </DeskSection>
  </section>
);
export const Facts = ({ rows }) => (
  <dl className="tdrFacts">
    {rows
      .filter((r) => r && r[1] !== null && r[1] !== undefined && r[1] !== "—")
      .map(([name, value, small]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            {value}
            {small && <small>{small}</small>}
          </dd>
        </div>
      ))}
  </dl>
);
// One line of a list: what it is, what is said of it, and its state. With `open`
// the whole line is a button.
export function Line({
  title,
  small = [],
  children = null,
  open = null,
  ...more
}) {
  const text = (
    <span>
      <b>{title}</b>
      {small.filter(Boolean).map((words, i) => (
        <small key={i}>{words}</small>
      ))}
    </span>
  );
  return (
    <li {...more}>
      {open ? (
        <button type="button" className="workRow tdrOpen" onClick={open}>
          {text}
          {children}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      ) : (
        <>
          {text}
          {children}
        </>
      )}
    </li>
  );
}
export const None = ({ children }) => <p className="rateNote">{children}</p>;
