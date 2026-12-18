import { Status, due } from "./WorkList";
import { StepBar } from "./StepBar";
export function DetailPanel({ row, config, advance, scan, open }) {
  return (
    <div className="panel padBox detail">
      <Status row={row} />
      <h2>{row.title}</h2>
      {row.meta}
      <p>
        {row.owner} · Due {due(row.offset)}
      </p>
      <StepBar steps={config.steps} current={row.step} />
      <div className="chips">
        {open && <button onClick={open}>Open</button>}
        {row.step < config.steps.length - 1 && (
          <button className="primary" onClick={() => advance(row)}>
            Next step · {config.steps[row.step + 1]}
          </button>
        )}
        {scan && <button onClick={scan}>Photo</button>}
      </div>
    </div>
  );
}
