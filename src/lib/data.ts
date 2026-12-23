import { fetchAllRows } from "@/lib/fetch-all-rows";
import { adjustmentTotal, goalInForce } from "@/lib/goal-adjustments";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  BonusTier,
  DriveForNineCampaign,
  DriveForNineResult,
  GoalAdjustment,
  GoalAdjustmentKind,
  GoalBasis,
  MonthPlan,
  MonthlyGoal,
  ProductionEntry,
  ProfitabilityStatus,
  Quarter,
  ScheduleDay,
} from "@/lib/types";

type PracticeRow = {
  id: string;
  slug: string;
  name: string;
};

type MonthlyGoalRow = {
  month: string;
  s1p_goal: string | number;
  historical_adjusted_actual: string | number | null;
  official_s1p_actual: string | number | null;
  closed: boolean;
  profitability_status: ProfitabilityStatus;
  close_note: string | null;
  closed_at: string | null;
};

type MasterGoalRow = {
  month: string;
  amount: string | number;
};

type GoalAdjustmentRow = {
  id: string;
  month: string;
  basis: GoalBasis;
  amount: string | number;
  kind: GoalAdjustmentKind;
  reason: string;
  created_at: string;
};

type MonthPlanRow = {
  id: string;
  month: string;
  avg_mth_doctor_day: string | number;
  avg_friday_doctor_day: string | number;
  planned_workday_count: number;
  tracks_doctors: boolean;
};

type ScheduleDayRow = {
  month_plan_id: string;
  work_date: string;
  day_type: "mth" | "friday";
  doctors: string | number;
  original_doctors: string | number;
  change_reason: string | null;
  attendance_confirmed_at: string | null;
};

type ProductionEntryRow = {
  work_date: string;
  total_production: string | number;
  credit_adjustments: string | number;
  note: string | null;
};

type BonusTierRow = {
  threshold_pct: string | number;
  amount: string | number;
};

type DriveForNineRow = {
  month: string;
  active: boolean;
  qualification_pct: string | number;
  result: DriveForNineResult;
};

export type PracticeData = {
  practice: PracticeRow;
  monthlyGoals: MonthlyGoal[];
  monthPlans: MonthPlan[];
  productionEntries: ProductionEntry[];
  bonusTiers: BonusTier[];
  driveForNineCampaigns: DriveForNineCampaign[];
  quarters: Quarter[];
  // Years whose goals are locked: changes go through logged adjustments.
  lockedYears: string[];
  // Newest first. Master-budget adjustments are only included for viewers
  // allowed to see the master budget.
  goalAdjustments: GoalAdjustment[];
};

export const practiceSlug = "wichita-endodontics";

function toNumber(value: string | number | null | undefined) {
  return value === null || value === undefined ? undefined : Number(value);
}

function monthId(date: string) {
  return date.slice(0, 7);
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long" }).format(
    new Date(`${month}-01T12:00:00`),
  );
}

export function buildQuarters(goals: MonthlyGoal[]): Quarter[] {
  // Derive quarter buckets from whatever goal months exist instead of hardcoding
  // a single year, so the app keeps working as new years are added.
  const buckets = new Map<
    string,
    { year: number; quarter: number; months: string[] }
  >();

  for (const goal of goals) {
    const [year, monthNumber] = goal.month.split("-").map(Number);

    if (!Number.isFinite(year) || !Number.isFinite(monthNumber)) {
      continue;
    }

    const quarter = Math.floor((monthNumber - 1) / 3) + 1;
    const key = `${year}-${quarter}`;
    const bucket = buckets.get(key) ?? { year, quarter, months: [] };
    bucket.months.push(goal.month);
    buckets.set(key, bucket);
  }

  const multipleYears = new Set([...buckets.values()].map((b) => b.year)).size > 1;

  return [...buckets.values()]
    .sort((a, b) => a.year - b.year || a.quarter - b.quarter)
    .map((bucket) => {
      const months = [...bucket.months].sort();
      const statuses = months.map(
        (month) =>
          goals.find((goal) => goal.month === month)?.profitabilityStatus ??
          "unknown",
      );
      const profitabilityStatus: ProfitabilityStatus = statuses.includes(
        "unfavorable",
      )
        ? "unfavorable"
        : statuses.every((status) => status === "favorable")
          ? "favorable"
          : "unknown";

      return {
        label: multipleYears
          ? `Q${bucket.quarter} ${bucket.year}`
          : `Q${bucket.quarter}`,
        months,
        profitabilityStatus,
      };
    });
}

// Today's date at the practice, "YYYY-MM-DD".
export function currentPracticeDate() {
  // The practice is in Wichita (US Central). Resolve the date in that timezone
  // so the active month doesn't flip hours early under UTC.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function currentPracticeMonth() {
  return currentPracticeDate().slice(0, 7);
}

export function getActiveMonth(goals: MonthlyGoal[]) {
  const currentMonth = currentPracticeMonth();
  const openMonths = goals
    .filter((goal) => !goal.closed)
    .map((goal) => goal.month)
    .sort();

  if (openMonths.includes(currentMonth)) {
    return currentMonth;
  }

  // The current month is closed or not set up yet. Prefer the most recent open
  // month that has already started: several months can be open at once while
  // they wait on official numbers, and in January (before the new year is set
  // up) the dashboard should sit on December, not jump back to the oldest
  // unclosed month.
  const latestStartedOpenMonth = openMonths
    .filter((month) => month < currentMonth)
    .at(-1);

  return (
    latestStartedOpenMonth ??
    openMonths[0] ??
    goals.at(-1)?.month ??
    currentMonth
  );
}

export type PracticeDataOptions = {
  // The master goal (S1P's board budget) is hidden from staff. It is only read
  // when the caller has checked canViewMasterGoal for the signed-in user, so a
  // page that forgets to ask can never hand it to the browser.
  includeMasterGoals?: boolean;
};

export async function getPracticeData({
  includeMasterGoals = false,
}: PracticeDataOptions = {}): Promise<PracticeData> {
  const supabase = getSupabaseAdminClient();
  const { data: practice, error: practiceError } = await supabase
    .from("practices")
    .select("id,slug,name")
    .eq("slug", practiceSlug)
    .single<PracticeRow>();

  if (practiceError) {
    throw new Error(practiceError.message);
  }

  // These reference tables are small (a handful of rows per year), so a single
  // request each is safe.
  const [
    monthlyGoalsResult,
    monthPlansResult,
    bonusTiersResult,
    driveForNineResult,
    masterGoalsResult,
    goalLocksResult,
    goalAdjustmentsResult,
  ] = await Promise.all([
    supabase
      .from("monthly_goals")
      .select(
        "month,s1p_goal,historical_adjusted_actual,official_s1p_actual,closed,profitability_status,close_note,closed_at",
      )
      .eq("practice_id", practice.id)
      .order("month", { ascending: true }),
    supabase
      .from("month_plans")
      .select(
        "id,month,avg_mth_doctor_day,avg_friday_doctor_day,planned_workday_count,tracks_doctors",
      )
      .eq("practice_id", practice.id)
      .order("month", { ascending: true }),
    supabase
      .from("bonus_tiers")
      .select("threshold_pct,amount")
      .eq("practice_id", practice.id)
      .order("threshold_pct", { ascending: true }),
    supabase
      .from("drive_for_nine_campaigns")
      .select("month,active,qualification_pct,result")
      .eq("practice_id", practice.id)
      .order("month", { ascending: true }),
    includeMasterGoals
      ? supabase
          .from("master_goals")
          .select("month,amount")
          .eq("practice_id", practice.id)
      : Promise.resolve({ data: [] as MasterGoalRow[], error: null }),
    supabase.from("goal_locks").select("year").eq("practice_id", practice.id),
    // Without permission to see the master budget, its adjustments are never
    // read at all.
    (includeMasterGoals
      ? supabase.from("goal_adjustments").select(
          "id,month,basis,amount,kind,reason,created_at",
        )
      : supabase
          .from("goal_adjustments")
          .select("id,month,basis,amount,kind,reason,created_at")
          .eq("basis", "staff")
    )
      .eq("practice_id", practice.id)
      .order("created_at", { ascending: false }),
  ]);

  for (const result of [
    monthlyGoalsResult,
    monthPlansResult,
    bonusTiersResult,
    driveForNineResult,
    masterGoalsResult,
    goalLocksResult,
    goalAdjustmentsResult,
  ]) {
    if (result.error) {
      throw new Error(result.error.message);
    }
  }

  const planRows = (monthPlansResult.data ?? []) as MonthPlanRow[];
  const planIds = planRows.map((plan) => plan.id);

  // The daily tables are read in full, across every year. Bounding them to the
  // active year made the previous year's rows vanish at rollover: a December
  // still waiting on its official close showed $0, and prior-year entries
  // dropped out of the Entry page and the CSV export. fetchAllRows pages past
  // the PostgREST row cap, so nothing is silently cut off as the tables grow.
  const [productionRows, scheduleRows] = await Promise.all([
    fetchAllRows<ProductionEntryRow>((from, to) =>
      supabase
        .from("production_entries")
        .select("work_date,total_production,credit_adjustments,note", {
          count: "exact",
        })
        .eq("practice_id", practice.id)
        .order("work_date", { ascending: true })
        .range(from, to),
    ),
    planIds.length > 0
      ? fetchAllRows<ScheduleDayRow>((from, to) =>
          supabase
            .from("schedule_days")
            .select(
              "month_plan_id,work_date,day_type,doctors,original_doctors,change_reason,attendance_confirmed_at",
              { count: "exact" },
            )
            .in("month_plan_id", planIds)
            .order("work_date", { ascending: true })
            .order("month_plan_id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve<ScheduleDayRow[]>([]),
  ]);

  const masterGoalByMonth = new Map(
    ((masterGoalsResult.data ?? []) as MasterGoalRow[]).map((row) => [
      monthId(row.month),
      Number(row.amount),
    ]),
  );
  const goalAdjustments = (
    (goalAdjustmentsResult.data ?? []) as GoalAdjustmentRow[]
  ).map(
    (row): GoalAdjustment => ({
      id: row.id,
      month: monthId(row.month),
      basis: row.basis,
      amount: Number(row.amount),
      kind: row.kind,
      reason: row.reason,
      createdAt: row.created_at,
    }),
  );
  // The stored goal is the original budget; the goal in force adds the logged
  // adjustments. Everything downstream (bonus tiers, forecasts, exports) reads
  // the goal in force.
  const monthlyGoals = ((monthlyGoalsResult.data ?? []) as MonthlyGoalRow[]).map(
    (goal): MonthlyGoal => {
      const month = monthId(goal.month);
      const baseStaffGoal = Number(goal.s1p_goal);
      const baseMasterGoal = masterGoalByMonth.get(month);

      return {
        month,
        label: monthLabel(month),
        staffGoal: goalInForce(
          baseStaffGoal,
          adjustmentTotal(goalAdjustments, month, "staff"),
        ),
        masterGoal:
          baseMasterGoal === undefined
            ? undefined
            : goalInForce(
                baseMasterGoal,
                adjustmentTotal(goalAdjustments, month, "master"),
              ),
        baseStaffGoal,
        baseMasterGoal,
        closed: goal.closed,
        officialS1PActual: toNumber(goal.official_s1p_actual),
        historicalAdjustedActual: toNumber(goal.historical_adjusted_actual),
        profitabilityStatus: goal.profitability_status,
        closeNote: goal.close_note ?? undefined,
        closedAt: goal.closed_at ?? undefined,
      };
    },
  );
  const monthPlans = planRows.map((plan): MonthPlan => {
    const scheduledDays = scheduleRows
      .filter((day) => day.month_plan_id === plan.id)
      .map(
        (day): ScheduleDay => ({
          date: day.work_date,
          dayType: day.day_type,
          doctors: Number(day.doctors),
          originalDoctors: Number(day.original_doctors),
          changeReason: day.change_reason ?? undefined,
          attendanceConfirmed: day.attendance_confirmed_at !== null,
        }),
      );

    return {
      month: monthId(plan.month),
      tracksDoctors: plan.tracks_doctors,
      plannedWorkdayCount: plan.planned_workday_count,
      plannedProductionDates: scheduledDays.map((day) => day.date),
      avgMthDoctorDay: Number(plan.avg_mth_doctor_day),
      avgFridayDoctorDay: Number(plan.avg_friday_doctor_day),
      scheduledDays,
    };
  });
  const productionEntries = productionRows.map(
    (entry): ProductionEntry => ({
      date: entry.work_date,
      totalProduction: Number(entry.total_production),
      creditAdjustments: Number(entry.credit_adjustments),
      note: entry.note ?? undefined,
    }),
  );
  const bonusTiers = ((bonusTiersResult.data ?? []) as BonusTierRow[]).map(
    (tier) => ({
      thresholdPct: Number(tier.threshold_pct),
      amount: Number(tier.amount),
    }),
  );
  const driveForNineCampaigns = (
    (driveForNineResult.data ?? []) as DriveForNineRow[]
  ).map((campaign) => ({
    month: monthId(campaign.month),
    active: campaign.active,
    qualificationPct: Number(campaign.qualification_pct),
    result: campaign.result,
  }));

  return {
    practice,
    monthlyGoals,
    monthPlans,
    productionEntries,
    bonusTiers,
    driveForNineCampaigns,
    quarters: buildQuarters(monthlyGoals),
    lockedYears: ((goalLocksResult.data ?? []) as { year: number }[])
      .map((lock) => String(lock.year))
      .sort(),
    goalAdjustments,
  };
}
