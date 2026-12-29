import { ChevronRight } from "lucide-react";
export const percent = (bp, unit = " %") => (bp / 100).toFixed(2) + unit;
export const Row = ({ label, children }) => (
  <div className="noteRow">
    <span>{label}</span>
    <b>{children}</b>
  </div>
);
// A state is a word with a colour, never a colour alone.
export const Word = ({
  t,
  text,
  values = {},
  bad = false,
  good = false,
  plain = false,
}) => (
  <span
    className="noteState"
    data-tone={bad ? "bad" : good ? "good" : undefined}
  >
    {plain ? text : t(text, values)}
  </span>
);
export const Step = ({ icon: Icon, title, detail, open }) => (
  <button type="button" className="workRow labourStep" onClick={open}>
    <span aria-hidden="true">
      <Icon size={18} />
    </span>
    <span>
      <b>{title}</b>
      <small>{detail}</small>
    </span>
    <ChevronRight size={18} aria-hidden="true" />
  </button>
);
