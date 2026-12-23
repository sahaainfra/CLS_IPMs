// A saved link takes precedence, including when a milestone has been renamed.
export function milestoneLink(activity, milestones) {
  const code = activity.code.replace(/^.+\.MS-(\d+)$/, "M-$1");
  return milestones.find((m) =>
    activity.project_milestone_id
      ? m.id === activity.project_milestone_id
      : m.code === (activity.milestone || code),
  );
}
