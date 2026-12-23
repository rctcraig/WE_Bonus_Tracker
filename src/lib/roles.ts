import type { Role } from "@/lib/types";

export const roleLabels: Record<Role, string> = {
  admin: "Admin",
  manager: "Office Manager",
  doctor: "Doctor",
  leadership: "Leadership",
  staff: "Staff",
};

export function canInvite(role: Role) {
  return role === "admin" || role === "manager";
}

export function canEditProduction(role: Role) {
  return role === "admin" || role === "manager";
}

export function canCloseMonth(role: Role) {
  return role === "admin" || role === "manager";
}

export function canReopenMonth(role: Role) {
  return role === "admin";
}

export function canViewInsights(role: Role) {
  return role === "admin" || role === "manager" || role === "doctor";
}

// The master goal is S1P's board budget, tracked beside the staff goal. Staff
// see one scoreboard (the staff goal); mirrors can_view_master_goals() in SQL.
export function canViewMasterGoal(role: Role) {
  return role === "admin" || role === "manager" || role === "doctor";
}

// Each doctor's official monthly production (from S1P's report) is entered and
// seen by admins only; mirrors the policies on doctor_monthly_production.
export function canManageDoctorProduction(role: Role) {
  return role === "admin";
}

export function assignableRolesFor(role: Role): Role[] {
  if (role === "admin") {
    return ["manager", "doctor", "leadership", "staff"];
  }

  if (role === "manager") {
    return ["doctor", "leadership", "staff"];
  }

  return [];
}
