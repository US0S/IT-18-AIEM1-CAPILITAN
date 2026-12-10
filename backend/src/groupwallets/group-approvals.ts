export function effectiveApprovalsRequired(
  configuredApprovalsRequired: number,
  totalMembers: number,
) {
  return Math.min(
    configuredApprovalsRequired,
    Math.max(0, totalMembers - 1),
  );
}
