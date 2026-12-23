import { fetchAllRows } from "@/lib/fetch-all-rows";
import type { MonthFigure } from "@/lib/my-history";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

// Server-only readers for each doctor's official monthly production (S1P's
// doctor production report, entered by an admin).
//
// These use the service role, which bypasses row level security, so the CALLER
// decides who may see the result:
// - every doctor's figures: admins only (canManageDoctorProduction);
// - one doctor's figures: that doctor, through getMyDoctor, or an admin;
// - team averages: any doctor with My numbers, because an average over three
//   or more doctors does not give away any one of them.

export type DoctorMonthFigure = MonthFigure & { doctorId: string };

type ProductionRow = {
  doctor_id: string;
  month: string;
  amount: string | number;
};

function toFigure(row: ProductionRow): DoctorMonthFigure {
  return {
    doctorId: row.doctor_id,
    month: String(row.month).slice(0, 7),
    amount: Number(row.amount),
  };
}

export async function getDoctorProduction(
  practiceId: string,
): Promise<DoctorMonthFigure[]> {
  const supabase = getSupabaseAdminClient();
  const rows = await fetchAllRows<ProductionRow>((from, to) =>
    supabase
      .from("doctor_monthly_production")
      .select("doctor_id,month,amount", { count: "exact" })
      .eq("practice_id", practiceId)
      .order("month", { ascending: true })
      .order("doctor_id", { ascending: true })
      .range(from, to),
  );

  return rows.map(toFigure);
}

// One doctor's official figures, all years. Pass only the signed-in user's own
// doctor id (see getMyDoctor) when calling this for a doctor's personal view.
export async function getDoctorProductionForDoctor(
  practiceId: string,
  doctorId: string,
): Promise<MonthFigure[]> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("doctor_monthly_production")
    .select("doctor_id,month,amount")
    .eq("practice_id", practiceId)
    .eq("doctor_id", doctorId)
    .order("month", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as ProductionRow[]).map((row) => {
    const figure = toFigure(row);

    return { month: figure.month, amount: figure.amount };
  });
}

// The fewest doctors a month needs before its average is shown to a doctor.
// With two, a doctor could work out the other's figure from the average.
export const TEAM_AVERAGE_MIN_DOCTORS = 3;

// The average official figure per doctor for each month, left out for any
// month with too few doctors to keep each one's figure to themselves.
export function teamAverages(
  figures: DoctorMonthFigure[],
  minDoctors = TEAM_AVERAGE_MIN_DOCTORS,
): MonthFigure[] {
  const byMonth = new Map<string, { total: number; doctors: Set<string> }>();

  for (const figure of figures) {
    const month = byMonth.get(figure.month) ?? {
      total: 0,
      doctors: new Set<string>(),
    };

    month.total += figure.amount;
    month.doctors.add(figure.doctorId);
    byMonth.set(figure.month, month);
  }

  return [...byMonth]
    .filter(([, month]) => month.doctors.size >= minDoctors)
    .map(([month, value]) => ({
      month,
      amount: value.total / value.doctors.size,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export async function getTeamMonthlyAverages(practiceId: string) {
  return teamAverages(await getDoctorProduction(practiceId));
}
