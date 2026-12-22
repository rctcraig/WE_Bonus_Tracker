import { toDoctorFraction } from "@/lib/doctor-days";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Doctor, DoctorDay } from "@/lib/types";

// Server-only readers for the doctor roster and per-doctor days.
//
// These use the service role, which bypasses row level security, so the CALLER
// decides who may see the result. Per-doctor attendance and contracted days are
// for admins and office managers: only call these after checking
// canEditProduction for the signed-in user, and never from getPracticeData,
// which feeds pages every role can open.

type DoctorRow = {
  id: string;
  full_name: string;
  short_name: string;
  sort_order: number;
  first_day: string | null;
  last_day: string | null;
  usual_mon: string | number;
  usual_tue: string | number;
  usual_wed: string | number;
  usual_thu: string | number;
  usual_fri: string | number;
  user_id: string | null;
  personal_tracking_enabled: boolean;
};

type DoctorContractRow = {
  doctor_id: string;
  year: number;
  contracted_days: string | number;
};

type DoctorDayRow = {
  doctor_id: string;
  work_date: string;
  scheduled: string | number;
  worked: string | number | null;
};

export async function getDoctorRoster(practiceId: string): Promise<Doctor[]> {
  const supabase = getSupabaseAdminClient();
  const { data: doctorRows, error: doctorError } = await supabase
    .from("doctors")
    .select(
      "id,full_name,short_name,sort_order,first_day,last_day,usual_mon,usual_tue,usual_wed,usual_thu,usual_fri,user_id,personal_tracking_enabled",
    )
    .eq("practice_id", practiceId)
    .order("sort_order", { ascending: true })
    .order("short_name", { ascending: true });

  if (doctorError) {
    throw new Error(doctorError.message);
  }

  const doctors = (doctorRows ?? []) as DoctorRow[];

  if (doctors.length === 0) {
    return [];
  }

  const { data: contractRows, error: contractError } = await supabase
    .from("doctor_contracts")
    .select("doctor_id,year,contracted_days")
    .in(
      "doctor_id",
      doctors.map((doctor) => doctor.id),
    );

  if (contractError) {
    throw new Error(contractError.message);
  }

  const contractsByDoctor = new Map<string, Record<string, number>>();

  for (const contract of (contractRows ?? []) as DoctorContractRow[]) {
    const contracts = contractsByDoctor.get(contract.doctor_id) ?? {};
    contracts[String(contract.year)] = Number(contract.contracted_days);
    contractsByDoctor.set(contract.doctor_id, contracts);
  }

  return doctors.map((doctor) => ({
    id: doctor.id,
    fullName: doctor.full_name,
    shortName: doctor.short_name,
    sortOrder: doctor.sort_order,
    firstDay: doctor.first_day ?? undefined,
    lastDay: doctor.last_day ?? undefined,
    usualDays: [
      toDoctorFraction(doctor.usual_mon),
      toDoctorFraction(doctor.usual_tue),
      toDoctorFraction(doctor.usual_wed),
      toDoctorFraction(doctor.usual_thu),
      toDoctorFraction(doctor.usual_fri),
    ],
    contractedDays: contractsByDoctor.get(doctor.id) ?? {},
    linkedUserId: doctor.user_id ?? undefined,
    personalTrackingEnabled: doctor.personal_tracking_enabled,
  }));
}

function toDoctorDay(row: DoctorDayRow): DoctorDay {
  return {
    doctorId: row.doctor_id,
    date: row.work_date,
    scheduled: toDoctorFraction(row.scheduled),
    worked: row.worked === null ? undefined : toDoctorFraction(row.worked),
  };
}

function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const day = new Date(year, monthNumber, 0).getDate();

  return `${month}-${String(day).padStart(2, "0")}`;
}

// One month is at most a few hundred rows, well inside a single response.
export async function getDoctorDaysForMonth(
  practiceId: string,
  month: string,
): Promise<DoctorDay[]> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("doctor_days")
    .select("doctor_id,work_date,scheduled,worked")
    .eq("practice_id", practiceId)
    .gte("work_date", `${month}-01`)
    .lte("work_date", lastDayOfMonth(month))
    .order("work_date", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as DoctorDayRow[]).map(toDoctorDay);
}

// A full year is over a thousand rows, so it is read in pages.
export async function getDoctorDaysForYear(
  practiceId: string,
  year: string,
): Promise<DoctorDay[]> {
  const supabase = getSupabaseAdminClient();
  const rows = await fetchAllRows<DoctorDayRow>((from, to) =>
    supabase
      .from("doctor_days")
      .select("doctor_id,work_date,scheduled,worked", { count: "exact" })
      .eq("practice_id", practiceId)
      .gte("work_date", `${year}-01-01`)
      .lte("work_date", `${year}-12-31`)
      .order("work_date", { ascending: true })
      .order("doctor_id", { ascending: true })
      .range(from, to),
  );

  return rows.map(toDoctorDay);
}

// One doctor's days for a year. Pass only the signed-in user's own doctor id
// (see getMyDoctor) when calling this for a doctor's personal view.
export async function getDoctorDaysForDoctor(
  practiceId: string,
  doctorId: string,
  year: string,
): Promise<DoctorDay[]> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("doctor_days")
    .select("doctor_id,work_date,scheduled,worked")
    .eq("practice_id", practiceId)
    .eq("doctor_id", doctorId)
    .gte("work_date", `${year}-01-01`)
    .lte("work_date", `${year}-12-31`)
    .order("work_date", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as DoctorDayRow[]).map(toDoctorDay);
}
