/**
 * Normalize a user's group_name into a canonical service key.
 * @param {string} groupName
 * @returns {'PENSION'|'ACCOUNTS'|'GPF'|null}
 */
function resolveDepartmentGroup(groupName) {
  const norm = (groupName || '').trim().toUpperCase();
  if (!norm) return null;
  if (norm.includes('PENSION') || norm.includes('ADMINISTRATION') || norm === 'ADMIN') {
    return 'PENSION';
  }
  if (norm.includes('ACCOUNTS')) {
    return 'ACCOUNTS';
  }
  if (norm.includes('FUND') || norm.includes('GPF')) {
    return 'GPF';
  }
  return null;
}

const COMPLETED_STATUSES = ['Completed', 'Resolved', 'Closed'];

/**
 * Compute overall token/entry status from active service column values.
 */
function computeOverallStatus(servicePension, serviceAccounts, serviceGpf, serviceWorkshop = null) {
  const active = [servicePension, serviceAccounts, serviceGpf, serviceWorkshop].filter(Boolean);
  if (active.length === 0) return 'Pending';
  if (active.every(s => COMPLETED_STATUSES.includes(s))) {
    const isWorkshopOnly = Boolean(serviceWorkshop) && !servicePension && !serviceAccounts && !serviceGpf;
    return isWorkshopOnly ? 'Completed' : 'Resolved';
  }
  if (active.some(s => s === 'In Progress')) return 'In Progress';
  return 'Pending';
}

module.exports = {
  resolveDepartmentGroup,
  COMPLETED_STATUSES,
  computeOverallStatus
};
