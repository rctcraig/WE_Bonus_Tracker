"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { currentPracticeMonth } from "@/lib/data";
import { MONTH_NAMES } from "@/lib/my-history";
import { canManageDoctorProduction } from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const MAX_AMOUNT = 100_000_000;

export type DoctorProductionCell = {
  doctorId: string;
  // "YYYY-MM"
  month: string;
  // null clears the figure.
  amount: number | null;
};

// Saves the official monthly figures an admin has typed in from S1P's doctor
// production report. Only the cells that changed are sent.
export async function saveDoctorProduction(input: {
  year: number;
  cells: DoctorProductionCell[];
}) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canManageDoctorProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "Only an admin can enter doctor production.",
    };
  }

  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2100) {
    return { ok: false, message: "Choose a valid year." };
  }

  if (input.cells.length === 0) {
    return { ok: true, message: "Nothing to save." };
  }

  if (input.cells.length > 1000) {
    return { ok: false, message: "Too many figures in one save." };
  }

  const currentMonth = currentPracticeMonth();
  const seen = new Set<string>();

  for (const cell of input.cells) {
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(cell.month) ||
      !cell.month.startsWith(`${input.year}-`)
    ) {
      return { ok: false, message: "Every figure must fall in the chosen year." };
    }

    if (cell.amount !== null && cell.month > currentMonth) {
      return {
        ok: false,
        message: `${MONTH_NAMES[Number(cell.month.slice(5)) - 1]} ${input.year} has not happened yet, so it cannot have a final figure.`,
      };
    }

    if (
      cell.amount !== null &&
      (!Number.isFinite(cell.amount) ||
        cell.amount < 0 ||
        cell.amount > MAX_AMOUNT)
    ) {
      return { ok: false, message: "Every figure must be zero or more." };
    }

    const key = `${cell.doctorId}|${cell.month}`;

    if (seen.has(key)) {
      return { ok: false, message: "Each doctor's month can only appear once." };
    }

    seen.add(key);
  }

  const supabase = getSupabaseAdminClient();
  const { data: doctors, error: doctorError } = await supabase
    .from("doctors")
    .select("id")
    .eq("practice_id", currentProfile.practiceId);

  if (doctorError) {
    return { ok: false, message: doctorError.message };
  }

  const doctorIds = new Set((doctors ?? []).map((doctor) => doctor.id));

  if (input.cells.some((cell) => !doctorIds.has(cell.doctorId))) {
    return {
      ok: false,
      message: "One of those doctors is no longer on the roster. Reload and try again.",
    };
  }

  const toSave = input.cells.filter(
    (cell): cell is DoctorProductionCell & { amount: number } =>
      cell.amount !== null,
  );
  const toClear = input.cells.filter((cell) => cell.amount === null);

  if (toSave.length > 0) {
    const { error } = await supabase.from("doctor_monthly_production").upsert(
      toSave.map((cell) => ({
        doctor_id: cell.doctorId,
        practice_id: currentProfile.practiceId,
        month: `${cell.month}-01`,
        amount: Math.round(cell.amount * 100) / 100,
        entered_by: currentProfile.userId,
      })),
      { onConflict: "doctor_id,month" },
    );

    if (error) {
      return { ok: false, message: error.message };
    }
  }

  for (const doctorId of new Set(toClear.map((cell) => cell.doctorId))) {
    const { error } = await supabase
      .from("doctor_monthly_production")
      .delete()
      .eq("practice_id", currentProfile.practiceId)
      .eq("doctor_id", doctorId)
      .in(
        "month",
        toClear
          .filter((cell) => cell.doctorId === doctorId)
          .map((cell) => `${cell.month}-01`),
      );

    if (error) {
      return { ok: false, message: error.message };
    }
  }

  // The change log is open to office managers, who cannot see per-doctor
  // production, so it records that figures changed and for which months,
  // never the figures or whose they were.
  const months = [...new Set(input.cells.map((cell) => cell.month))].sort();

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "doctor_production_saved",
    tableName: "doctor_monthly_production",
    afterData: {
      year: input.year,
      months,
      figures_saved: toSave.length,
      figures_cleared: toClear.length,
    },
  });

  revalidatePath("/admin/doctor-production");
  revalidatePath("/admin");
  revalidatePath("/my-numbers");

  const parts = [
    toSave.length > 0
      ? `${toSave.length} ${toSave.length === 1 ? "figure" : "figures"} saved`
      : null,
    toClear.length > 0
      ? `${toClear.length} cleared`
      : null,
  ].filter(Boolean);

  return { ok: true, message: `${parts.join(", ")}.` };
}
