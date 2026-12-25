// The project of a page that is opened under Both projects.
export const ProjectChoice = ({ data, scope, choose, t }) =>
  scope === "all" &&
  data.projects.length > 1 && (
    <select
      className="singleProject"
      aria-label={t("Project")}
      value={data.project}
      onChange={(e) => choose(e.target.value)}
    >
      {data.projects.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  );
export const Rows = ({ t, head, rows, className = "" }) => (
  <div className={"finRates procCheck " + className}>
    <table>
      <thead>
        <tr>
          {head.map((label) => (
            <th key={label} scope="col">
              {t(label)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>
            {cells.map((c, n) => (
              <td key={n}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
export const Facts = ({ rows, t }) => (
  <dl className="finDimensions">
    {rows.filter(Boolean).map(([label, value]) => (
      <div key={label}>
        <dt>{t(label)}</dt>
        <dd>
          <b>{value}</b>
        </dd>
      </div>
    ))}
  </dl>
);
