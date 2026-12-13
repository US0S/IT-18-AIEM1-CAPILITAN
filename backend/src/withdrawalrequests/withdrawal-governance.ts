export interface WithdrawalGovernance {
  requiredAdminApprovals: number;
  requiredMemberApprovals: number;
}

export function calculateWithdrawalGovernance(
  authorityCount: number,
  regularMemberCount: number,
  requesterRole: string,
  availableAuthorityCount: number,
  availableMemberCount: number,
): WithdrawalGovernance {
  const role = requesterRole.toLowerCase();
  const requesterIsAuthority = role === 'owner' || role === 'admin';
  let requiredAdminApprovals = 0;
  let requiredMemberApprovals = 0;

  if (authorityCount === 1) {
    if (requesterIsAuthority) {
      requiredAdminApprovals = 0;
      requiredMemberApprovals = Math.ceil(0.8 * regularMemberCount);
    } else {
      requiredAdminApprovals = 1;
      requiredMemberApprovals = Math.ceil(0.6 * regularMemberCount);
    }
  } else if (authorityCount === 2) {
    if (requesterIsAuthority) {
      requiredAdminApprovals = 1;
      requiredMemberApprovals = Math.ceil(0.8 * regularMemberCount);
    } else {
      requiredAdminApprovals = 2;
      requiredMemberApprovals = Math.ceil(0.6 * regularMemberCount);
    }
  } else if (authorityCount === 3) {
    requiredAdminApprovals = 2;
    requiredMemberApprovals = Math.ceil(0.6 * regularMemberCount);
  } else if (authorityCount >= 4) {
    requiredAdminApprovals = 3;
    requiredMemberApprovals = Math.ceil(0.6 * regularMemberCount);
  }

  return {
    requiredAdminApprovals: Math.min(requiredAdminApprovals, availableAuthorityCount),
    requiredMemberApprovals: Math.min(requiredMemberApprovals, availableMemberCount),
  };
}
