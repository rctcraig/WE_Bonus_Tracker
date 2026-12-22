"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { isDoctorFraction } from "@/lib/doctor-days";
import { canEditProduction } from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DayType } from "@/lib/types";
import { isValidIsoDate } from "@/lib/validation";

type SetupScheduleDayInput = {
  date: string;
  dayType: DayType;
  doctors: number;
  originalDoctors: number;
  changeReason?: string;
  // Doctor id -> full day (1), half day (0.5) or off (0). Sent when the month
  // is planned doctor by doctor.
  doctorSchedule?: Record<string, number>;
};

type SaveMonthSetupInput = {
  month: string;
  staffGoal: number;
  // number = set it, null = clear it, undefined = leave whatever is stored.
  masterGoal?: number | null;
  avgMthDoctorDay: number;
  avgFridayDoctorDay: number;
  plannedWorkdayCount: number;
  // True to plan (or keep planning) this month doctor by doctor. Once a month
  // is saved that way it stays that way.
  tracksDoctors?: boolean;
  scheduleDays: SetupScheduleDayInput[];
};

function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const day = new Date(year, monthNumber, 0).getDate();

  return `${month}-${String(day).padStart(2, "0")}`;
}

function toMonthDate(month: string) {
  return `${month}-01`;
}

// Round to cents rather than whole dollars; the columns are numeric(12,2) and
// goals carry cents. Invalid values are rejected with a message instead of
// being coerced to 0, which could silently wipe out a goal on a typo.
function toCents(value: number) {
  return Math.round(value * 100) / 100;
}

function isNonNegativeNumber(value: number) {
  return Number.isFinite(value) && value >= 0;
}

export async function saveMonthSetup(input: SaveMonthSetupInput) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to update month setup.",
    };
  }

  if (!/^\d{4}-\d{2}$/.test(input.month)) {
    return { ok: false, message: "Choose a valid month." };
  }

  if (!isNonNegativeNumber(input.staffGoal)) {
    return { ok: false, message: "The staff goal must be zero or more." };
  }

  if (
    input.masterGoal !== undefined &&
    input.masterGoal !== null &&
    !isNonNegativeNumber(input.masterGoal)
  ) {
    return { ok: false, message: "The master goal must be zero or more." };
  }

  if (
    !isNonNegativeNumber(input.avgMthDoctorDay) ||
    !isNonNegativeNumber(input.avgFridayDoctorDay)
  ) {
    return {
      ok: false,
      message: "Average doctor-day amounts must be zero or more.",
    };
  }

  if (!isNonNegativeNumber(input.plannedWorkdayCount)) {
    return { ok: false, message: "Planned workdays must be zero or more." };
  }

  const scheduleDays = input.scheduleDays
    .filter((day) => isValidIsoDate(day.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (
    scheduleDays.some(
      (day) =>
        !isNonNegativeNumber(day.doctors) ||
        !isNonNegativeNumber(day.originalDoctors),
    )
  ) {
    return {
      ok: false,
      message: "Doctor counts for each scheduled day must be zero or more.",
    };
  }

  if (scheduleDays.some((day) => !day.date.startsWith(input.month))) {
    return {
      ok: false,
      message: "Every scheduled day must fall within the selected month.",
    };
  }

  const uniqueDates = new Set(scheduleDays.map((day) => day.date));

  if (uniqueDates.size !== scheduleDays.length) {
    return { ok: false, message: "Each scheduled date can only appear once." };
  }

  const supabase = getSupabaseAdminClient();
  const monthDate = toMonthDate(input.month);
  const tracksDoctors = input.tracksDoctors === true;

  if (tracksDoctors) {
    const { data: roster, error: rosterError } = await supabase
      .from("doctors")
      .select("id")
      .eq("practice_id", currentProfile.practiceId);

    if (rosterError) {
      return { ok: false, message: rosterError.message };
    }

    const rosterIds = new Set((roster ?? []).map((doctor) => doctor.id));

    for (const day of scheduleDays) {
      for (const [doctorId, fraction] of Object.entries(
        day.doctorSchedule ?? {},
      )) {
        if (!rosterIds.has(doctorId)) {
          return {
            ok: false,
            message: `${day.date} lists a doctor who is not on the roster. Reload and try again.`,
          };
        }

        if (!isDoctorFraction(fraction)) {
          return {
            ok: false,
            message: `Each doctor on ${day.date} must be in, a half day, or out.`,
          };
        }
      }
    }
  }

  const { data: existingGoal, error: existingGoalError } = await supabase
    .from("monthly_goals")
    .select("s1p_goal,closed")
    .eq("practice_id", currentProfile.practiceId)
    .eq("month", monthDate)
    .maybeSingle();

  if (existingGoalError) {
    return { ok: false, message: existingGoalError.message };
  }

  if (existingGoal?.closed) {
    return {
      ok: false,
      message: `${input.month} is closed and can no longer be edited.`,
    };
  }

  // Once a year's goals are locked, the stored goals are the original budget
  // and Setup may not change them: changes are logged as adjustments instead.
  const year = input.month.slice(0, 4);
  const { data: goalLock, error: goalLockError } = await supabase
    .from("goal_locks")
    .select("year")
    .eq("practice_id", currentProfile.practiceId)
    .eq("year", Number(year))
    .maybeSingle();

  if (goalLockError) {
    return { ok: false, message: goalLockError.message };
  }

  const goalsLocked = Boolean(goalLock);

  if (
    goalsLocked &&
    (!existingGoal || Number(existingGoal.s1p_goal) !== toCents(input.staffGoal))
  ) {
    return {
      ok: false,
      message: `Goals for ${year} are locked. Record the change as an adjustment on the History page.`,
    };
  }

  const { data: existingMasterGoal, error: existingMasterGoalError } =
    await supabase
      .from("master_goals")
      .select("amount")
      .eq("practice_id", currentProfile.practiceId)
      .eq("month", monthDate)
      .maybeSingle();

  if (existingMasterGoalError) {
    return { ok: false, message: existingMasterGoalError.message };
  }

  const masterGoalBefore = existingMasterGoal
    ? Number(existingMasterGoal.amount)
    : null;
  const masterGoalAfter =
    input.masterGoal === undefined
      ? masterGoalBefore
      : input.masterGoal === null
        ? null
        : toCents(input.masterGoal);

  if (goalsLocked && masterGoalAfter !== masterGoalBefore) {
    return {
      ok: false,
      message: `Goals for ${year} are locked. Record the change as an adjustment on the History page.`,
    };
  }

  // Capture the pre-save plan so the audit event can show what changed; the
  // staff goal drives the bonus, so its history matters.
  const { data: existingPlan } = await supabase
    .from("month_plans")
    .select("id,avg_mth_doctor_day,avg_friday_doctor_day,planned_workday_count")
    .eq("practice_id", currentProfile.practiceId)
    .eq("month", monthDate)
    .maybeSingle();
  let beforeScheduleDayCount = 0;

  if (existingPlan) {
    const { count } = await supabase
      .from("schedule_days")
      .select("id", { count: "exact", head: true })
      .eq("month_plan_id", existingPlan.id);

    beforeScheduleDayCount = count ?? 0;
  }

  const { error: goalError } = await supabase.from("monthly_goals").upsert(
    {
      practice_id: currentProfile.practiceId,
      month: monthDate,
      s1p_goal: toCents(input.staffGoal),
    },
    { onConflict: "practice_id,month" },
  );

  if (goalError) {
    return { ok: false, message: goalError.message };
  }

  // The master goal is written after the staff goal so the month row it hangs
  // off always exists first.
  if (masterGoalAfter !== masterGoalBefore) {
    const { error: masterGoalError } =
      masterGoalAfter === null
        ? await supabase
            .from("master_goals")
            .delete()
            .eq("practice_id", currentProfile.practiceId)
            .eq("month", monthDate)
        : await supabase.from("master_goals").upsert(
            {
              practice_id: currentProfile.practiceId,
              month: monthDate,
              amount: masterGoalAfter,
            },
            { onConflict: "practice_id,month" },
          );

    if (masterGoalError) {
      return { ok: false, message: masterGoalError.message };
    }
  }

  const { data: plan, error: planError } = await supabase
    .from("month_plans")
    .upsert(
      {
        practice_id: currentProfile.practiceId,
        month: monthDate,
        avg_mth_doctor_day: toCents(input.avgMthDoctorDay),
        avg_friday_doctor_day: toCents(input.avgFridayDoctorDay),
        planned_workday_count: Math.max(
          Math.round(input.plannedWorkdayCount),
          0,
        ),
        // Only ever switched on here; omitting it leaves the stored value.
        ...(tracksDoctors ? { tracks_doctors: true } : {}),
      },
      { onConflict: "practice_id,month" },
    )
    .select("id")
    .single();

  if (planError || !plan) {
    return { ok: false, message: planError?.message ?? "Plan save failed." };
  }

  // Upsert first and prune afterwards so a failure partway through never
  // leaves the month without its schedule (the old delete-then-insert could
  // wipe every day if the insert failed).
  if (scheduleDays.length > 0) {
    const { error: upsertError } = await supabase.from("schedule_days").upsert(
      scheduleDays.map((day) => ({
        month_plan_id: plan.id,
        work_date: day.date,
        day_type: day.dayType,
        doctors: day.doctors,
        original_doctors: day.originalDoctors,
        change_reason: day.changeReason?.trim() || null,
      })),
      { onConflict: "month_plan_id,work_date" },
    );

    if (upsertError) {
      return { ok: false, message: upsertError.message };
    }
  }

  let scheduledDoctorDays = 0;

  if (tracksDoctors) {
    // Days already confirmed at entry record what actually happened; Setup
    // must not rewrite them. They are corrected on the Entry page.
    const { data: confirmedRows, error: confirmedError } = await supabase
      .from("schedule_days")
      .select("work_date")
      .eq("month_plan_id", plan.id)
      .not("attendance_confirmed_at", "is", null);

    if (confirmedError) {
      return { ok: false, message: confirmedError.message };
    }

    const confirmedDates = new Set(
      (confirmedRows ?? []).map((row) => String(row.work_date)),
    );
    const plannedRows = scheduleDays
      .filter((day) => !confirmedDates.has(day.date))
      .flatMap((day) =>
        Object.entries(day.doctorSchedule ?? {}).map(([doctorId, fraction]) => ({
          practice_id: currentProfile.practiceId,
          doctor_id: doctorId,
          work_date: day.date,
          scheduled: fraction,
        })),
      );

    scheduledDoctorDays = plannedRows.reduce(
      (sum, row) => sum + row.scheduled,
      0,
    );

    // Only `scheduled` is written, so a `worked` value is never touched. The
    // database then recalculates each day's headcount from these rows.
    if (plannedRows.length > 0) {
      const { error: doctorDaysError } = await supabase
        .from("doctor_days")
        .upsert(plannedRows, { onConflict: "doctor_id,work_date" });

      if (doctorDaysError) {
        return { ok: false, message: doctorDaysError.message };
      }
    }

    // Clear rows the plan no longer contains: days dropped from the month, and
    // doctors no longer listed on a day that is still open to planning.
    const { data: storedRows, error: storedError } = await supabase
      .from("doctor_days")
      .select("id,doctor_id,work_date")
      .eq("practice_id", currentProfile.practiceId)
      .gte("work_date", monthDate)
      .lte("work_date", lastDayOfMonth(input.month));

    if (storedError) {
      return { ok: false, message: storedError.message };
    }

    const scheduledDates = new Set(scheduleDays.map((day) => day.date));
    const plannedKeys = new Set(
      plannedRows.map((row) => `${row.work_date}|${row.doctor_id}`),
    );
    const staleIds = (storedRows ?? [])
      .filter((row) => {
        const date = String(row.work_date);

        if (!scheduledDates.has(date)) {
          return true;
        }

        return (
          !confirmedDates.has(date) &&
          !plannedKeys.has(`${date}|${row.doctor_id}`)
        );
      })
      .map((row) => row.id);

    // Deleted in small batches: the ids travel in the request URL.
    for (let start = 0; start < staleIds.length; start += 50) {
      const { error: staleError } = await supabase
        .from("doctor_days")
        .delete()
        .in("id", staleIds.slice(start, start + 50));

      if (staleError) {
        return { ok: false, message: staleError.message };
      }
    }
  }

  let pruneQuery = supabase
    .from("schedule_days")
    .delete()
    .eq("month_plan_id", plan.id);

  if (scheduleDays.length > 0) {
    pruneQuery = pruneQuery.not(
      "work_date",
      "in",
      `(${scheduleDays.map((day) => day.date).join(",")})`,
    );
  }

  const { error: pruneError } = await pruneQuery;

  if (pruneError) {
    return { ok: false, message: pruneError.message };
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: existingGoal ? "month_setup_saved" : "month_setup_created",
    tableName: "monthly_goals",
    beforeData: existingGoal
      ? {
          month: input.month,
          s1p_goal: Number(existingGoal.s1p_goal),
          master_goal: masterGoalBefore,
          avg_mth_doctor_day: existingPlan
            ? Number(existingPlan.avg_mth_doctor_day)
            : null,
          avg_friday_doctor_day: existingPlan
            ? Number(existingPlan.avg_friday_doctor_day)
            : null,
          planned_workday_count: existingPlan?.planned_workday_count ?? null,
          schedule_day_count: beforeScheduleDayCount,
        }
      : undefined,
    afterData: {
      month: input.month,
      s1p_goal: toCents(input.staffGoal),
      master_goal: masterGoalAfter,
      avg_mth_doctor_day: toCents(input.avgMthDoctorDay),
      avg_friday_doctor_day: toCents(input.avgFridayDoctorDay),
      planned_workday_count: Math.max(Math.round(input.plannedWorkdayCount), 0),
      schedule_day_count: scheduleDays.length,
      ...(tracksDoctors
        ? { scheduled_doctor_days_open_to_planning: scheduledDoctorDays }
        : {}),
    },
  });

  revalidatePath("/");
  revalidatePath("/setup");
  revalidatePath("/history");
  revalidatePath("/insights");
  revalidatePath("/entry");

  return { ok: true, message: `${input.month} setup saved.` };
}
