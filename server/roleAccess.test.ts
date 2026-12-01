import { describe, expect, it } from "vitest";
import { dashboardRoleAccessPolicy } from "./roleAccess";

describe("dashboardRoleAccessPolicy", () => {
  it.each(["Super Admin", "School Owner"])("forces %s to all-campus access", (roleName) => {
    expect(dashboardRoleAccessPolicy(roleName)).toMatchObject({
      isGlobal: true,
      allowsGlobal: true,
      requiresBranch: false,
    });
  });

  it.each(["Finance Manager", "Admissions", "Support Lead", "Custom Role"])(
    "allows %s to be assigned to all campuses",
    (roleName) => {
      expect(dashboardRoleAccessPolicy(roleName)).toMatchObject({
        isGlobal: false,
        allowsGlobal: true,
        requiresBranch: false,
      });
    },
  );

  it.each(["Branch Principal", "Teacher"])("keeps %s restricted to one campus", (roleName) => {
    expect(dashboardRoleAccessPolicy(roleName)).toMatchObject({
      isGlobal: false,
      allowsGlobal: false,
      requiresBranch: true,
    });
  });

  it("still requires a linked teacher profile for the Teacher role", () => {
    expect(dashboardRoleAccessPolicy("Teacher").requiresTeacherProfile).toBe(true);
    expect(dashboardRoleAccessPolicy("Finance Manager").requiresTeacherProfile).toBe(false);
  });
});
