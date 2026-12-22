"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { canEditProduction } from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export async function saveBudgetRates(input: {
  year: number;
  mthRate: number;
  fridayRate: number;
}) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to change budget rates.",
    };
  }

  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2100) {
    return { ok: false, message: "Choose a valid year." };
  }

  if (!Number.isFinite(input.mthRate) || input.mthRate <= 0) {
    return {
      ok: false,
      message: "Enter the Monday-Thursday production per doctor-day.",
    };
  }

  if (!Number.isFinite(input.fridayRate) || input.fridayRate < 0) {
    return {
      ok: false,
      message: "Enter the Friday production per doctor-day (zero or more).",
    };
  }

  const supabase = getSupabaseAdminClient();
  const mthRate = Math.round(input.mthRate * 100) / 100;
  const fridayRate = Math.round(input.fridayRate * 100) / 100;
  const { data: before } = await supabase
    .from("budget_years")
    .select("target_mth_doctor_day,target_friday_doctor_day")
    .eq("practice_id", currentProfile.practiceId)
    .eq("year", input.year)
    .maybeSingle();
  const { error } = await supabase.from("budget_years").upsert(
    {
      practice_id: currentProfile.practiceId,
      year: input.year,
      target_mth_doctor_day: mthRate,
      target_friday_doctor_day: fridayRate,
    },
    { onConflict: "practice_id,year" },
  );

  if (error) {
    return { ok: false, message: error.message };
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "budget_rates_saved",
    tableName: "budget_years",
    beforeData: before
      ? {
          year: input.year,
          mth: Number(before.target_mth_doctor_day),
          friday: Number(before.target_friday_doctor_day),
        }
      : undefined,
    afterData: { year: input.year, mth: mthRate, friday: fridayRate },
  });

  revalidatePath("/insights");

  return { ok: true, message: `${input.year} budget rates saved.` };
}
