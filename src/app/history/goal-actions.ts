"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { getPracticeData } from "@/lib/data";
import {
  goalAdjustmentKindLabels,
  isGoalAdjustmentKind,
  monthRange,
  planAdjustment,
} from "@/lib/goal-adjustments";
import {
  canEditProduction,
  canReopenMonth,
  canViewMasterGoal,
} from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { GoalAdjustmentKind, GoalBasis } from "@/lib/types";

function revalidateGoalPages() {
  revalidatePath("/");
  revalidatePath("/history");
  revalidatePath("/insights");
  revalidatePath("/setup");
}

function isValidYear(year: number) {
  return Number.isInteger(year) && year >= 2000 && year <= 2100;
}

function isValidMonth(month: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

// Locking fixes the year's monthly goals as the original budget. From then on
// they change only through recordGoalAdjustment.
export async function lockGoals(input: { year: number }) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return { ok: false, message: "You do not have permission to lock goals." };
  }

  if (!isValidYear(input.year)) {
    return { ok: false, message: "Choose a valid year." };
  }

  const supabase = getSupabaseAdminClient();
  const { data: months, error: monthsError } = await supabase
    .from("monthly_goals")
    .select("month")
    .eq("practice_id", currentProfile.practiceId)
    .gte("month", `${input.year}-01-01`)
    .lte("month", `${input.year}-12-01`);

  if (monthsError) {
    return { ok: false, message: monthsError.message };
  }

  if ((months ?? []).length < 12) {
    return {
      ok: false,
      message: `Set up all twelve months of ${input.year} before locking; ${
        (months ?? []).length
      } exist so far.`,
    };
  }

  const { error } = await supabase.from("goal_locks").upsert(
    {
      practice_id: currentProfile.practiceId,
      year: input.year,
      locked_by: currentProfile.userId,
    },
    { onConflict: "practice_id,year", ignoreDuplicates: true },
  );

  if (error) {
    return { ok: false, message: error.message };
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "goals_locked",
    tableName: "goal_locks",
    afterData: { year: input.year },
  });

  revalidateGoalPages();

  return { ok: true, message: `${input.year} goals are locked.` };
}

// Unlocking lets Setup edit the original goals again. Adjustments already
// recorded stay in force on top of whatever the originals become, so this is
// admin-only and needs a reason.
export async function unlockGoals(input: { year: number; reason: string }) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canReopenMonth(currentProfile.role)) {
    return { ok: false, message: "Only admins can unlock a year's goals." };
  }

  if (!isValidYear(input.year)) {
    return { ok: false, message: "Choose a valid year." };
  }

  const reason = input.reason.trim();

  if (!reason) {
    return { ok: false, message: "A reason is required to unlock goals." };
  }

  const supabase = getSupabaseAdminClient();
  const { data: removed, error } = await supabase
    .from("goal_locks")
    .delete()
    .eq("practice_id", currentProfile.practiceId)
    .eq("year", input.year)
    .select("year");

  if (error) {
    return { ok: false, message: error.message };
  }

  if (!removed || removed.length === 0) {
    return { ok: false, message: `${input.year} goals are not locked.` };
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "goals_unlocked",
    tableName: "goal_locks",
    reason,
    beforeData: { year: input.year },
  });

  revalidateGoalPages();

  return { ok: true, message: `${input.year} goals are unlocked.` };
}

export async function recordGoalAdjustment(input: {
  // Which goal the change applies to.
  basis: GoalBasis | "both";
  kind: GoalAdjustmentKind;
  fromMonth: string;
  toMonth: string;
  // Signed amount applied to each month in the range.
  amountPerMonth: number;
  reason: string;
}) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to adjust goals.",
    };
  }

  if (!isValidMonth(input.fromMonth) || !isValidMonth(input.toMonth)) {
    return { ok: false, message: "Choose valid months." };
  }

  if (input.toMonth < input.fromMonth) {
    return { ok: false, message: "The last month cannot be before the first." };
  }

  if (!isGoalAdjustmentKind(input.kind)) {
    return { ok: false, message: "Choose what kind of adjustment this is." };
  }

  const reason = input.reason.trim();

  if (!reason) {
    return { ok: false, message: "Give the reason for the adjustment." };
  }

  if (!["staff", "master", "both"].includes(input.basis)) {
    return { ok: false, message: "Choose which goal to adjust." };
  }

  const bases: GoalBasis[] =
    input.basis === "both" ? ["staff", "master"] : [input.basis];
  const amount = Math.round(input.amountPerMonth * 100) / 100;
  // Admins and managers may see the master budget, so the goals in force are
  // read with it included to validate a master adjustment.
  const data = await getPracticeData({
    includeMasterGoals: canViewMasterGoal(currentProfile.role),
  });
  const plan = planAdjustment({
    months: monthRange(input.fromMonth, input.toMonth),
    bases,
    amount,
    goals: data.monthlyGoals,
    lockedYears: data.lockedYears,
  });

  if (!plan.ok) {
    return plan;
  }

  // One insert for every row, so the adjustment lands whole or not at all.
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from("goal_adjustments").insert(
    plan.rows.map((row) => ({
      practice_id: currentProfile.practiceId,
      month: `${row.month}-01`,
      basis: row.basis,
      amount: row.amount,
      kind: input.kind,
      reason,
      created_by: currentProfile.userId,
    })),
  );

  if (error) {
    return { ok: false, message: error.message };
  }

  const monthCount = new Set(plan.rows.map((row) => row.month)).size;

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "goal_adjusted",
    tableName: "goal_adjustments",
    reason,
    afterData: {
      month:
        input.fromMonth === input.toMonth
          ? input.fromMonth
          : `${input.fromMonth} to ${input.toMonth}`,
      basis: input.basis,
      kind: input.kind,
      amount_per_month: amount,
      months: monthCount,
    },
  });

  revalidateGoalPages();

  return {
    ok: true,
    message: `${goalAdjustmentKindLabels[input.kind]} recorded for ${monthCount} ${
      monthCount === 1 ? "month" : "months"
    }.`,
  };
}
