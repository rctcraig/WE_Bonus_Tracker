import type { BudgetRates } from "@/lib/budget-bridge";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

// Server-only. Budget assumptions sit with the master budget, so call this
// only after checking canViewMasterGoal for the signed-in user.
export async function getBudgetRates(
  practiceId: string,
  year: string,
): Promise<BudgetRates | undefined> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("budget_years")
    .select("target_mth_doctor_day,target_friday_doctor_day")
    .eq("practice_id", practiceId)
    .eq("year", Number(year))
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data
    ? {
        mth: Number(data.target_mth_doctor_day),
        friday: Number(data.target_friday_doctor_day),
      }
    : undefined;
}
