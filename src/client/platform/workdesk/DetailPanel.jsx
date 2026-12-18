import { projects } from "../../modules/ui/home/homeConfig";
import { Status, due } from "./WorkList";
import { StepBar } from "./StepBar";
export function DetailPanel({ row, config, advance, scan, open }) {
  return (
    <div className="panel padBox detail">
      {row.date ? (
        <b className="muted">
          {projects.find((p) => p.code === row.project)?.name}
        </b>
      ) : (
        <Status row={row} />
      )}
      <h2>{row.title}</h2>
      {row.meta}
      {row.date ? (
        <dl className="facts">
          <div>
            <dt>Status</dt>
            <dd>
              <Status row={row} />
            </dd>
          </div>
          <div>
            <dt>Owner</dt>
            <dd>{row.owner}</dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>{row.date}</dd>
          </div>
          <div>
            <dt>Next step</dt>
            <dd>{config.steps[row.step + 1] || "Complete"}</dd>
          </div>
        </dl>
      ) : (
        <p>
          {row.owner} · Due {due(row.offset)}
        </p>
      )}
      <StepBar steps={config.steps} current={row.step} />
      <div className="chips">
        {open && <button onClick={open}>Open</button>}
        {advance && row.step < config.steps.length - 1 && (
          <button className="primary" onClick={() => advance(row)}>
            Next step · {config.steps[row.step + 1]}
          </button>
        )}
        {scan && <button onClick={scan}>Photo</button>}
      </div>
    </div>
  );
}
