import { getSupabaseServerClient } from "@/lib/supabase/server";

// A doctor's private production figures and goals.
//
// These tables are read ONLY through the signed-in user's own session, never
// the service-role client: the database refuses the service role outright, and
// row level security returns only rows the session's user owns, and only while
// "My numbers" is switched on for them. Keep every query for these tables in
// this file and in src/app/my-numbers/actions.ts.

export type PrivateNumbers = {
  daily: { date: string; amount: number }[];
  monthly: { month: string; amount: number }[];
  goals?: { staffGoal?: number; masterGoal?: number };
};

// Daily figures for the year and the one before it (enough to compare a month
// with the same month a year earlier), month totals for every year, and the
// year's goals.
export async function getMyPrivateNumbers(
  userId: string,
  year: string,
): Promise<PrivateNumbers> {
  const supabase = await getSupabaseServerClient();
  const [dailyResult, monthlyResult, goalsResult] = await Promise.all([
    supabase
      .from("private_daily_production")
      .select("work_date,amount")
      .eq("user_id", userId)
      .gte("work_date", `${Number(year) - 1}-01-01`)
      .lte("work_date", `${year}-12-31`)
      .order("work_date", { ascending: true }),
    supabase
      .from("private_monthly_production")
      .select("month,amount")
      .eq("user_id", userId)
      .order("month", { ascending: true }),
    supabase
      .from("private_goals")
      .select("staff_goal,master_goal")
      .eq("user_id", userId)
      .eq("year", Number(year))
      .maybeSingle(),
  ]);

  for (const result of [dailyResult, monthlyResult, goalsResult]) {
    if (result.error) {
      throw new Error(result.error.message);
    }
  }

  return {
    daily: (dailyResult.data ?? []).map((row) => ({
      date: String(row.work_date),
      amount: Number(row.amount),
    })),
    monthly: (monthlyResult.data ?? []).map((row) => ({
      month: String(row.month).slice(0, 7),
      amount: Number(row.amount),
    })),
    goals: goalsResult.data
      ? {
          staffGoal:
            goalsResult.data.staff_goal === null
              ? undefined
              : Number(goalsResult.data.staff_goal),
          masterGoal:
            goalsResult.data.master_goal === null
              ? undefined
              : Number(goalsResult.data.master_goal),
        }
      : undefined,
  };
}
