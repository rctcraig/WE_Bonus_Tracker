"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { dayTypeForDate, isDoctorFraction } from "@/lib/doctor-days";
import { canEditProduction } from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ProductionEntry } from "@/lib/types";
import { isValidIsoDate } from "@/lib/validation";

type SupabaseAdminClient = ReturnType<typeof getSupabaseAdminClient>;

async function findClosedOrMissingMonth(
  supabase: SupabaseAdminClient,
  practiceId: string,
  months: string[],
) {
  const { data, error } = await supabase
    .from("monthly_goals")
    .select("month,closed")
    .eq("practice_id", practiceId)
    .in(
      "month",
      months.map((month) => `${month}-01`),
    );

  if (error) {
    return { ok: false as const, message: error.message };
  }

  const goalsByMonth = new Map(
    (data ?? []).map((goal) => [String(goal.month).slice(0, 7), goal]),
  );

  for (const month of months) {
    const goal = goalsByMonth.get(month);

    if (!goal) {
      return {
        ok: false as const,
        message: `${month} is not set up for production entry.`,
      };
    }

    if (goal.closed) {
      return {
        ok: false as const,
        message: `${month} is closed and can no longer be edited.`,
      };
    }
  }

  return { ok: true as const };
}

// A production row, optionally with the doctors who worked that day (doctor id
// -> 1, 0.5 or 0). Sending attendance confirms it for that date.
export type ProductionEntryInput = ProductionEntry & {
  attendance?: Record<string, number>;
};

// Records who worked on each date and marks those days confirmed. Runs after
// the production rows are saved; months not planned doctor by doctor are
// skipped.
async function confirmAttendance(
  supabase: SupabaseAdminClient,
  practiceId: string,
  actorUserId: string,
  entries: Array<{ date: string; attendance: Record<string, number> }>,
) {
  const months = [...new Set(entries.map((entry) => entry.date.slice(0, 7)))];
  const { data: plans, error: plansError } = await supabase
    .from("month_plans")
    .select("id,month,tracks_doctors")
    .eq("practice_id", practiceId)
    .in(
      "month",
      months.map((month) => `${month}-01`),
    );

  if (plansError) {
    return { ok: false as const, message: plansError.message };
  }

  const planIdByMonth = new Map(
    (plans ?? [])
      .filter((plan) => plan.tracks_doctors)
      .map((plan) => [String(plan.month).slice(0, 7), plan.id]),
  );
  const tracked = entries.filter((entry) =>
    planIdByMonth.has(entry.date.slice(0, 7)),
  );

  if (tracked.length === 0) {
    return { ok: true as const, confirmedDays: 0 };
  }

  const dates = tracked.map((entry) => entry.date);
  const planIds = [...new Set(planIdByMonth.values())];
  const [existingResult, scheduleResult, rosterResult] = await Promise.all([
    supabase
      .from("doctor_days")
      .select("doctor_id,work_date,scheduled,worked")
      .eq("practice_id", practiceId)
      .in("work_date", dates),
    supabase
      .from("schedule_days")
      .select("work_date")
      .in("month_plan_id", planIds)
      .in("work_date", dates),
    supabase.from("doctors").select("id,short_name").eq("practice_id", practiceId),
  ]);

  for (const result of [existingResult, scheduleResult, rosterResult]) {
    if (result.error) {
      return { ok: false as const, message: result.error.message };
    }
  }

  const existingRows = existingResult.data ?? [];
  const nameById = new Map(
    (rosterResult.data ?? []).map((doctor) => [doctor.id, doctor.short_name]),
  );
  // Every doctor who was ticked, plus anyone already on record for the day:
  // a scheduled doctor left unticked is recorded as worked 0, not left blank.
  const rows = tracked.flatMap((entry) => {
    const doctorIds = new Set([
      ...Object.keys(entry.attendance),
      ...existingRows
        .filter((row) => String(row.work_date) === entry.date)
        .map((row) => row.doctor_id),
    ]);

    return [...doctorIds].map((doctorId) => ({
      practice_id: practiceId,
      doctor_id: doctorId,
      work_date: entry.date,
      worked: entry.attendance[doctorId] ?? 0,
    }));
  });

  // Only `worked` is written, so the plan in `scheduled` is preserved. The
  // database recalculates each day's headcount from these rows.
  if (rows.length > 0) {
    const { error } = await supabase
      .from("doctor_days")
      .upsert(rows, { onConflict: "doctor_id,work_date" });

    if (error) {
      return { ok: false as const, message: error.message };
    }
  }

  // A day worked outside the plan (an added Saturday, say) has no schedule row
  // yet; create one so the day counts and can be marked confirmed.
  const scheduledDates = new Set(
    (scheduleResult.data ?? []).map((row) => String(row.work_date)),
  );
  const missingScheduleDays = tracked
    .filter((entry) => !scheduledDates.has(entry.date))
    .map((entry) => ({
      month_plan_id: planIdByMonth.get(entry.date.slice(0, 7)) as string,
      work_date: entry.date,
      day_type: dayTypeForDate(entry.date),
      doctors: 0,
      original_doctors: 0,
      change_reason: "Added at entry",
    }));

  if (missingScheduleDays.length > 0) {
    const { error } = await supabase
      .from("schedule_days")
      .upsert(missingScheduleDays, { onConflict: "month_plan_id,work_date" });

    if (error) {
      return { ok: false as const, message: error.message };
    }
  }

  // The confirmed mark goes on last: if anything above failed, the day stays
  // unconfirmed and is simply confirmed again on the next save.
  const { error: confirmError } = await supabase
    .from("schedule_days")
    .update({
      attendance_confirmed_at: new Date().toISOString(),
      attendance_confirmed_by: actorUserId,
    })
    .in("month_plan_id", planIds)
    .in("work_date", dates);

  if (confirmError) {
    return { ok: false as const, message: confirmError.message };
  }

  const describe = (
    dayRows: Array<{ doctor_id: string; value: number | null }>,
  ) =>
    Object.fromEntries(
      dayRows.map((row) => [
        nameById.get(row.doctor_id) ?? row.doctor_id,
        row.value,
      ]),
    );
  const changedDates = dates.filter((date) => {
    const before = existingRows.filter((row) => String(row.work_date) === date);
    const after = rows.filter((row) => row.work_date === date);

    return (
      before.length !== after.length ||
      after.some((row) => {
        const previous = before.find((item) => item.doctor_id === row.doctor_id);

        return (
          !previous ||
          previous.worked === null ||
          Number(previous.worked) !== row.worked
        );
      })
    );
  });

  if (changedDates.length > 0) {
    await logAuditEvent({
      practiceId,
      actorUserId,
      eventType: "attendance_confirmed",
      tableName: "doctor_days",
      beforeData: Object.fromEntries(
        changedDates.map((date) => [
          date,
          describe(
            existingRows
              .filter((row) => String(row.work_date) === date)
              .map((row) => ({
                doctor_id: row.doctor_id,
                value: row.worked === null ? null : Number(row.worked),
              })),
          ),
        ]),
      ),
      afterData: Object.fromEntries(
        changedDates.map((date) => [
          date,
          describe(
            rows
              .filter((row) => row.work_date === date)
              .map((row) => ({ doctor_id: row.doctor_id, value: row.worked })),
          ),
        ]),
      ),
    });
  }

  return { ok: true as const, confirmedDays: tracked.length };
}

export async function saveProductionEntries(entries: ProductionEntryInput[]) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to save production entries.",
    };
  }

  if (entries.length === 0) {
    return { ok: false, message: "No production rows to save." };
  }

  for (const entry of entries) {
    if (!isValidIsoDate(entry.date)) {
      return { ok: false, message: "Each row needs a valid date." };
    }

    if (
      !Number.isFinite(entry.totalProduction) ||
      entry.totalProduction < 0 ||
      !Number.isFinite(entry.creditAdjustments) ||
      entry.creditAdjustments < 0
    ) {
      return {
        ok: false,
        message: `Production and credit amounts for ${entry.date} must be zero or more.`,
      };
    }
  }

  const dates = entries.map((entry) => entry.date);

  if (new Set(dates).size !== dates.length) {
    return {
      ok: false,
      message: "Each date can only appear once. Combine duplicate rows first.",
    };
  }

  const supabase = getSupabaseAdminClient();
  const attendanceEntries = entries.flatMap((entry) =>
    entry.attendance ? [{ date: entry.date, attendance: entry.attendance }] : [],
  );

  // Validate attendance before anything is written, so a bad payload cannot
  // leave production saved with the doctors half recorded.
  if (attendanceEntries.length > 0) {
    const { data: roster, error: rosterError } = await supabase
      .from("doctors")
      .select("id")
      .eq("practice_id", currentProfile.practiceId);

    if (rosterError) {
      return { ok: false, message: rosterError.message };
    }

    const rosterIds = new Set((roster ?? []).map((doctor) => doctor.id));

    for (const entry of attendanceEntries) {
      for (const [doctorId, fraction] of Object.entries(entry.attendance)) {
        if (!rosterIds.has(doctorId)) {
          return {
            ok: false,
            message: `${entry.date} lists a doctor who is not on the roster. Reload and try again.`,
          };
        }

        if (!isDoctorFraction(fraction)) {
          return {
            ok: false,
            message: `Each doctor on ${entry.date} must be in, a half day, or out.`,
          };
        }
      }
    }
  }

  const months = [...new Set(dates.map((date) => date.slice(0, 7)))];
  const monthCheck = await findClosedOrMissingMonth(
    supabase,
    currentProfile.practiceId,
    months,
  );

  if (!monthCheck.ok) {
    return monthCheck;
  }

  const rows = entries.map((entry) => ({
    practice_id: currentProfile.practiceId,
    work_date: entry.date,
    total_production: entry.totalProduction,
    credit_adjustments: entry.creditAdjustments,
    note: entry.note?.trim() || null,
    entered_by: currentProfile.userId,
  }));

  // Snapshot the rows being replaced so the audit trail records what the
  // numbers were before this save, not just what they became.
  const { data: beforeRows } = await supabase
    .from("production_entries")
    .select("work_date,total_production,credit_adjustments,note")
    .eq("practice_id", currentProfile.practiceId)
    .in("work_date", dates);

  const { error } = await supabase
    .from("production_entries")
    .upsert(rows, { onConflict: "practice_id,work_date" });

  if (error) {
    return { ok: false, message: error.message };
  }

  const beforeByDate = new Map(
    (beforeRows ?? []).map((row) => [
      String(row.work_date),
      {
        total_production: Number(row.total_production),
        credit_adjustments: Number(row.credit_adjustments),
        note: row.note,
      },
    ]),
  );
  // Only audit rows that actually changed; the client resends every visible
  // row on save, and logging untouched days would drown the trail in noise.
  const changedRows = rows.filter((row) => {
    const before = beforeByDate.get(row.work_date);

    return (
      !before ||
      before.total_production !== row.total_production ||
      before.credit_adjustments !== row.credit_adjustments ||
      (before.note ?? null) !== row.note
    );
  });

  if (changedRows.length > 0) {
    await logAuditEvent({
      practiceId: currentProfile.practiceId,
      actorUserId: currentProfile.userId,
      eventType: "production_entries_saved",
      tableName: "production_entries",
      beforeData: Object.fromEntries(
        changedRows.map((row) => [
          row.work_date,
          beforeByDate.get(row.work_date) ?? null,
        ]),
      ),
      afterData: Object.fromEntries(
        changedRows.map((row) => [
          row.work_date,
          {
            total_production: row.total_production,
            credit_adjustments: row.credit_adjustments,
            note: row.note,
          },
        ]),
      ),
    });
  }

  let confirmedDays = 0;

  if (attendanceEntries.length > 0) {
    const attendanceResult = await confirmAttendance(
      supabase,
      currentProfile.practiceId,
      currentProfile.userId,
      attendanceEntries,
    );

    if (!attendanceResult.ok) {
      revalidatePath("/");
      revalidatePath("/entry");
      revalidatePath("/history");

      return {
        ok: false,
        message: `Production was saved, but the doctors could not be confirmed: ${attendanceResult.message}`,
      };
    }

    confirmedDays = attendanceResult.confirmedDays;
  }

  revalidatePath("/");
  revalidatePath("/entry");
  revalidatePath("/history");
  revalidatePath("/setup");

  return {
    ok: true,
    message:
      confirmedDays > 0
        ? `${rows.length} production rows saved; doctors confirmed for ${confirmedDays} ${
            confirmedDays === 1 ? "day" : "days"
          }.`
        : `${rows.length} production rows saved.`,
  };
}

export async function deleteProductionEntry(date: string) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to delete production entries.",
    };
  }

  if (!isValidIsoDate(date)) {
    return { ok: false, message: "Choose a valid date to delete." };
  }

  const supabase = getSupabaseAdminClient();
  const monthCheck = await findClosedOrMissingMonth(
    supabase,
    currentProfile.practiceId,
    [date.slice(0, 7)],
  );

  if (!monthCheck.ok) {
    return monthCheck;
  }

  const { data: existing, error: existingError } = await supabase
    .from("production_entries")
    .select("id,total_production,credit_adjustments,note")
    .eq("practice_id", currentProfile.practiceId)
    .eq("work_date", date)
    .maybeSingle();

  if (existingError) {
    return { ok: false, message: existingError.message };
  }

  if (!existing) {
    return { ok: false, message: `No saved entry exists for ${date}.` };
  }

  const { error } = await supabase
    .from("production_entries")
    .delete()
    .eq("practice_id", currentProfile.practiceId)
    .eq("work_date", date);

  if (error) {
    return { ok: false, message: error.message };
  }

  // With the production gone, the day's attendance is no longer a confirmed
  // record: clear it back to the plan so the day is checked again if it is
  // re-entered. Best effort; the delete itself has already succeeded.
  const { data: monthPlan } = await supabase
    .from("month_plans")
    .select("id,tracks_doctors")
    .eq("practice_id", currentProfile.practiceId)
    .eq("month", `${date.slice(0, 7)}-01`)
    .maybeSingle();

  if (monthPlan?.tracks_doctors) {
    const { error: clearWorkedError } = await supabase
      .from("doctor_days")
      .update({ worked: null })
      .eq("practice_id", currentProfile.practiceId)
      .eq("work_date", date);
    const { error: clearConfirmedError } = await supabase
      .from("schedule_days")
      .update({ attendance_confirmed_at: null, attendance_confirmed_by: null })
      .eq("month_plan_id", monthPlan.id)
      .eq("work_date", date);

    if (clearWorkedError || clearConfirmedError) {
      console.error(
        `Clearing attendance for ${date} failed: ${
          (clearWorkedError ?? clearConfirmedError)?.message
        }`,
      );
    }
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "production_entry_deleted",
    tableName: "production_entries",
    recordId: existing.id,
    beforeData: {
      work_date: date,
      total_production: Number(existing.total_production),
      credit_adjustments: Number(existing.credit_adjustments),
      note: existing.note,
    },
  });

  revalidatePath("/");
  revalidatePath("/entry");
  revalidatePath("/history");
  revalidatePath("/setup");

  return { ok: true, message: `Removed the ${date} entry.` };
}
