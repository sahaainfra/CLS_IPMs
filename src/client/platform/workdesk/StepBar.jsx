export function StepBar({ steps, current }) {
  return (
    <ol className="steps">
      {steps.map((step, i) => (
        <li key={step} aria-current={current === i ? "step" : undefined}>
          {i < current ? "✓" : i + 1} {step}
        </li>
      ))}
    </ol>
  );
}
