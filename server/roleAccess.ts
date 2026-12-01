export const GLOBAL_DASHBOARD_ROLES = new Set(["Super Admin", "School Owner"]);
export const CAMPUS_ONLY_DASHBOARD_ROLES = new Set(["Branch Principal", "Teacher"]);

export type DashboardRoleAccessPolicy = {
  isGlobal: boolean;
  allowsGlobal: boolean;
  requiresBranch: boolean;
  requiresTeacherProfile: boolean;
};

/**
 * Access scope is assigned from the Users tab. Organisation leadership roles
 * are always global. Operational and custom roles may be assigned to either a
 * single campus or every campus, except for principals and teachers whose
 * records must remain campus-bound.
 */
export function dashboardRoleAccessPolicy(roleName: string): DashboardRoleAccessPolicy {
  const isGlobal = GLOBAL_DASHBOARD_ROLES.has(roleName);
  const allowsGlobal = isGlobal || !CAMPUS_ONLY_DASHBOARD_ROLES.has(roleName);
  return {
    isGlobal,
    allowsGlobal,
    requiresBranch: !allowsGlobal,
    requiresTeacherProfile: roleName === "Teacher",
  };
}

