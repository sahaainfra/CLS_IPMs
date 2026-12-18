export function ProjectSwitch({ projects, project, choose }) {
  const options =
    projects.length === 1
      ? projects
      : [{ code: "", short: "Both projects" }, ...projects];
  return (
    <div className="segments">
      {options.slice(0, projects.length > 3 ? 2 : 4).map((p) => (
        <button
          key={p.code}
          aria-pressed={project === p.code}
          onClick={() => choose(p.code)}
        >
          {p.short}
        </button>
      ))}
      {projects.length > 3 && (
        <select
          aria-label="More projects"
          value={project}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">More projects</option>
          {projects.slice(1).map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
