"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isValidIsoDate } from "@/lib/validation";

// Every write here goes through the signed-in user's own session, so the
// database's "owner only" rules decide what is allowed: a user can only ever
// write rows for their own login, and only while My numbers is switched on.
// Nothing is written to the audit log, which managers can read.

const MAX_AMOUNT = 100_000_000;
const NOT_ENABLED =
  "My numbers is not switched on for your login. An admin can turn it on from the Admin page.";

async function ownSession() {
  const supabase = await getSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return user ? { supabase, userId: user.id } : null;
}

function isAmount(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= MAX_AMOUNT;
}

function toCents(value: number) {
  return Math.round(value * 100) / 100;
}

function friendly(error: { code?: string; message: string }) {
  // 42501 = insufficient privilege, which is how a row level security
  // refusal on insert or update is reported.
  return error.code === "42501" || /row-level security/i.test(error.message)
    ? NOT_ENABLED
    : error.message;
}

export async function saveMyMonth(input: {
  month: string;
  // amount: null clears that day's figure.
  daily: { date: string; amount: number | null }[];
  // null clears the month total, falling back to the daily figures.
  monthTotal: number | null;
}) {
  const session = await ownSession();

  if (!session) {
    return { ok: false, message: "Sign in again to save your numbers." };
  }

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) {
    return { ok: false, message: "Choose a valid month." };
  }

  const dates = input.daily.map((row) => row.date);

  if (new Set(dates).size !== dates.length) {
    return { ok: false, message: "Each date can only appear once." };
  }

  for (const row of input.daily) {
    if (!isValidIsoDate(row.date) || !row.date.startsWith(`${input.month}-`)) {
      return { ok: false, message: "Every day must fall in the chosen month." };
    }

    if (row.amount !== null && !isAmount(row.amount)) {
      return {
        ok: false,
        message: `The figure for ${row.date} must be zero or more.`,
      };
    }
  }

  if (input.monthTotal !== null && !isAmount(input.monthTotal)) {
    return { ok: false, message: "The month total must be zero or more." };
  }

  const { supabase, userId } = session;
  const toSave = input.daily.flatMap((row) =>
    row.amount === null
      ? []
      : [{ user_id: userId, work_date: row.date, amount: toCents(row.amount) }],
  );
  const toClear = input.daily
    .filter((row) => row.amount === null)
    .map((row) => row.date);

  if (toSave.length > 0) {
    const { error } = await supabase
      .from("private_daily_production")
      .upsert(toSave, { onConflict: "user_id,work_date" });

    if (error) {
      return { ok: false, message: friendly(error) };
    }
  }

  if (toClear.length > 0) {
    const { error } = await supabase
      .from("private_daily_production")
      .delete()
      .eq("user_id", userId)
      .in("work_date", toClear);

    if (error) {
      return { ok: false, message: friendly(error) };
    }
  }

  const monthDate = `${input.month}-01`;
  const { error: totalError } =
    input.monthTotal === null
      ? await supabase
          .from("private_monthly_production")
          .delete()
          .eq("user_id", userId)
          .eq("month", monthDate)
      : await supabase.from("private_monthly_production").upsert(
          {
            user_id: userId,
            month: monthDate,
            amount: toCents(input.monthTotal),
          },
          { onConflict: "user_id,month" },
        );

  if (totalError) {
    return { ok: false, message: friendly(totalError) };
  }

  revalidatePath("/my-numbers");

  return { ok: true, message: "Saved. Only you can see these figures." };
}

export async function saveMyGoals(input: {
  year: number;
  staffGoal: number | null;
  masterGoal: number | null;
}) {
  const session = await ownSession();

  if (!session) {
    return { ok: false, message: "Sign in again to save your goals." };
  }

  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2100) {
    return { ok: false, message: "Choose a valid year." };
  }

  for (const goal of [input.staffGoal, input.masterGoal]) {
    if (goal !== null && !isAmount(goal)) {
      return { ok: false, message: "Goals must be zero or more." };
    }
  }

  const { supabase, userId } = session;
  const { error } =
    input.staffGoal === null && input.masterGoal === null
      ? await supabase
          .from("private_goals")
          .delete()
          .eq("user_id", userId)
          .eq("year", input.year)
      : await supabase.from("private_goals").upsert(
          {
            user_id: userId,
            year: input.year,
            staff_goal:
              input.staffGoal === null ? null : toCents(input.staffGoal),
            master_goal:
              input.masterGoal === null ? null : toCents(input.masterGoal),
          },
          { onConflict: "user_id,year" },
        );

  if (error) {
    return { ok: false, message: friendly(error) };
  }

  revalidatePath("/my-numbers");

  return { ok: true, message: "Goals saved." };
}

export async function deleteAllMyNumbers() {
  const session = await ownSession();

  if (!session) {
    return { ok: false, message: "Sign in again to remove your numbers." };
  }

  const { supabase, userId } = session;

  for (const table of [
    "private_daily_production",
    "private_monthly_production",
    "private_goals",
  ] as const) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId);

    if (error) {
      return { ok: false, message: friendly(error) };
    }
  }

  revalidatePath("/my-numbers");

  return { ok: true, message: "All of your private figures were removed." };
}
