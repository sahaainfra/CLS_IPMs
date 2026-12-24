import { projects } from "../../modules/ui/home/homeConfig";
import { Status, due } from "./WorkList";
import { StepBar } from "./StepBar";
export function DetailPanel({
  row,
  config,
  advance,
  scan,
  open,
  t = (key) => key,
}) {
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
            <dt>{t("Status")}</dt>
            <dd>
              <Status row={row} />
            </dd>
          </div>
          <div>
            <dt>{t("Owner")}</dt>
            <dd>{row.owner}</dd>
          </div>
          <div>
            <dt>{t(config.dateTitle?.(row) ?? "Due")}</dt>
            <dd>{row.date}</dd>
          </div>
          <div>
            <dt>{t("Next step")}</dt>
            <dd>{config.nextStep?.(row) || config.steps[row.step + 1] || t("Complete")}</dd>
          </div>
        </dl>
      ) : (
        <p>
          {row.owner} · {t("Due")} {due(row.offset)}
          <br />
          {t("Next step")} · {config.steps[row.step + 1] || t("Complete")}
        </p>
      )}
      {config.extraFacts?.(row)}
      <StepBar steps={config.steps} current={row.step} />
      <div className="chips">
        {open && <button onClick={open}>{t("Open")}</button>}
        {advance && row.step < config.steps.length - 1 && (
          <button className="primary" onClick={() => advance(row)}>
            {t("Next step")} · {config.steps[row.step + 1]}
          </button>
        )}
        {config.actions?.(row)}
        {scan && <button onClick={scan}>{t("Photo")}</button>}
      </div>
    </div>
  );
}
