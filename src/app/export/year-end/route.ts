import { getCurrentProfile } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { getPracticeData } from "@/lib/data";
import { getDoctorDaysForYear, getDoctorRoster } from "@/lib/doctors";
import { canEditProduction, canViewInsights } from "@/lib/roles";
import type { DayType } from "@/lib/types";
import { doctorYearEnd, yearEndMonths } from "@/lib/year-end";

export const dynamic = "force-dynamic";

function round2(value: number) {
  return Number(value.toFixed(2));
}

function csvResponse(csv: string, filename: string) {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(request: Request) {
  const profile = await getCurrentProfile();

  if (!profile) {
    return new Response("Sign in to download exports.", { status: 401 });
  }

  if (!canViewInsights(profile.role)) {
    return new Response("Your role cannot download this report.", {
      status: 403,
    });
  }

  const url = new URL(request.url);
  const year = url.searchParams.get("year") ?? "";
  const part = url.searchParams.get("part") ?? "months";

  if (!/^\d{4}$/.test(year)) {
    return new Response("Choose a year.", { status: 400 });
  }

  const data = await getPracticeData();

  if (part === "doctors") {
    // Each doctor's days are for admins and office managers only.
    if (!canEditProduction(profile.role)) {
      return new Response("Your role cannot download doctor days.", {
        status: 403,
      });
    }

    const [roster, days] = await Promise.all([
      getDoctorRoster(profile.practiceId),
      getDoctorDaysForYear(profile.practiceId, year),
    ]);
    const rows = doctorYearEnd(
      roster,
      days,
      new Map<string, DayType>(
        data.monthPlans.flatMap((plan) =>
          plan.scheduledDays.map((day) => [day.date, day.dayType] as const),
        ),
      ),
      year,
    );

    return csvResponse(
      toCsv(
        [
          "doctor",
          "contracted_days",
          "worked_mon_thu",
          "worked_friday",
          "worked_total",
          "against_contract",
          "scheduled_on_confirmed_days",
          "out_when_scheduled",
          "added_days",
          "half_days",
          "scheduled_not_yet_confirmed",
        ],
        rows.map((row) => [
          row.doctor.fullName,
          row.contracted ?? null,
          row.worked.mth,
          row.worked.friday,
          row.worked.total,
          row.beyondContract ?? null,
          row.scheduled,
          row.outWhenScheduled,
          row.addedDays,
          row.halfDays,
          row.unconfirmedScheduled,
        ]),
      ),
      `we-year-end-doctors-${year}.csv`,
    );
  }

  if (part !== "months") {
    return new Response("Unknown report part.", { status: 400 });
  }

  const months = yearEndMonths(
    data.monthlyGoals,
    data.monthPlans,
    data.productionEntries,
    year,
  );

  return csvResponse(
    toCsv(
      [
        "month",
        "closed",
        "production",
        "entered_production_mon_thu",
        "doctor_days_mon_thu",
        "per_mon_thu_doctor_day",
        "working_days_mon_thu",
        "entered_production_friday",
        "doctor_days_friday",
        "per_friday_doctor_day",
        "working_days_friday",
        "entered_production_unscheduled_days",
        "planned_by_doctor",
        "days_awaiting_doctor_confirmation",
      ],
      months.map((month) => [
        month.month,
        month.closed,
        round2(month.production),
        round2(month.entryProduction.mth),
        month.doctorDays.mth,
        month.doctorDays.mth > 0
          ? round2(month.entryProduction.mth / month.doctorDays.mth)
          : null,
        month.workdays.mth,
        round2(month.entryProduction.friday),
        month.doctorDays.friday,
        month.doctorDays.friday > 0
          ? round2(month.entryProduction.friday / month.doctorDays.friday)
          : null,
        month.workdays.friday,
        round2(month.entryProduction.unscheduled),
        month.tracksDoctors,
        month.unconfirmedDays,
      ]),
    ),
    `we-year-end-months-${year}.csv`,
  );
}
