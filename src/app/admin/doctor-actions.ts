"use server";

import { revalidatePath } from "next/cache";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth";
import { isDoctorFraction } from "@/lib/doctor-days";
import { canEditProduction } from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidIsoDate } from "@/lib/validation";

export type SaveDoctorInput = {
  // Omit to add a new doctor.
  id?: string;
  fullName: string;
  shortName: string;
  sortOrder: number;
  firstDay: string | null;
  lastDay: string | null;
  // Monday to Friday.
  usualDays: number[];
  // days: null removes that year's contract.
  contracts: { year: number; days: number | null }[];
  // The login this doctor signs in with, or null for none.
  userId: string | null;
  // Lets that login keep private production figures. Ignored without a login.
  personalTrackingEnabled: boolean;
};

function revalidateDoctorPages() {
  revalidatePath("/admin");
  revalidatePath("/setup");
  revalidatePath("/entry");
}

export async function saveDoctor(input: SaveDoctorInput) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to manage the doctor roster.",
    };
  }

  const fullName = input.fullName.trim();
  const shortName = input.shortName.trim();

  if (!fullName || !shortName) {
    return { ok: false, message: "Enter the doctor's name and short name." };
  }

  if (shortName.length > 16) {
    return {
      ok: false,
      message: "Keep the short name to 16 characters; it labels the day chips.",
    };
  }

  if (!Number.isInteger(input.sortOrder)) {
    return { ok: false, message: "Order must be a whole number." };
  }

  for (const [label, value] of [
    ["first day", input.firstDay],
    ["last day", input.lastDay],
  ] as const) {
    if (value !== null && !isValidIsoDate(value)) {
      return { ok: false, message: `Enter a valid ${label} or leave it blank.` };
    }
  }

  if (input.firstDay && input.lastDay && input.firstDay > input.lastDay) {
    return { ok: false, message: "The last day cannot be before the first day." };
  }

  if (input.usualDays.length !== 5 || !input.usualDays.every(isDoctorFraction)) {
    return {
      ok: false,
      message: "Each usual day must be a full day, a half day, or off.",
    };
  }

  for (const contract of input.contracts) {
    if (
      !Number.isInteger(contract.year) ||
      contract.year < 2000 ||
      contract.year > 2100
    ) {
      return { ok: false, message: "Contract years must be valid years." };
    }

    if (
      contract.days !== null &&
      (!Number.isFinite(contract.days) ||
        contract.days < 0 ||
        contract.days > 366)
    ) {
      return {
        ok: false,
        message: `Contracted days for ${contract.year} must be between 0 and 366.`,
      };
    }
  }

  const supabase = getSupabaseAdminClient();

  if (input.userId !== null) {
    const { data: login, error: loginError } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("user_id", input.userId)
      .eq("practice_id", currentProfile.practiceId)
      .maybeSingle();

    if (loginError) {
      return { ok: false, message: loginError.message };
    }

    if (!login) {
      return { ok: false, message: "That login is not a user of this practice." };
    }
  }

  const values = {
    full_name: fullName,
    short_name: shortName,
    sort_order: input.sortOrder,
    first_day: input.firstDay,
    last_day: input.lastDay,
    usual_mon: input.usualDays[0],
    usual_tue: input.usualDays[1],
    usual_wed: input.usualDays[2],
    usual_thu: input.usualDays[3],
    usual_fri: input.usualDays[4],
    user_id: input.userId,
    personal_tracking_enabled:
      input.userId !== null && input.personalTrackingEnabled,
  };
  let doctorId = input.id;

  if (doctorId) {
    const { data: updated, error } = await supabase
      .from("doctors")
      .update(values)
      .eq("id", doctorId)
      .eq("practice_id", currentProfile.practiceId)
      .select("id");

    if (error) {
      return { ok: false, message: doctorSaveErrorMessage(error) };
    }

    if (!updated || updated.length === 0) {
      return { ok: false, message: "That doctor no longer exists." };
    }
  } else {
    const { data: created, error } = await supabase
      .from("doctors")
      .insert({ practice_id: currentProfile.practiceId, ...values })
      .select("id")
      .single();

    if (error || !created) {
      return {
        ok: false,
        message: error ? doctorSaveErrorMessage(error) : "Doctor save failed.",
      };
    }

    doctorId = created.id;
  }

  const contractsToSet = input.contracts.filter(
    (contract): contract is { year: number; days: number } =>
      contract.days !== null,
  );
  const yearsToClear = input.contracts
    .filter((contract) => contract.days === null)
    .map((contract) => contract.year);

  if (contractsToSet.length > 0) {
    const { error } = await supabase.from("doctor_contracts").upsert(
      contractsToSet.map((contract) => ({
        doctor_id: doctorId,
        year: contract.year,
        contracted_days: contract.days,
      })),
      { onConflict: "doctor_id,year" },
    );

    if (error) {
      return { ok: false, message: error.message };
    }
  }

  if (yearsToClear.length > 0) {
    const { error } = await supabase
      .from("doctor_contracts")
      .delete()
      .eq("doctor_id", doctorId)
      .in("year", yearsToClear);

    if (error) {
      return { ok: false, message: error.message };
    }
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: input.id ? "doctor_saved" : "doctor_added",
    tableName: "doctors",
    recordId: doctorId,
    afterData: {
      doctor: shortName,
      first_day: input.firstDay,
      last_day: input.lastDay,
      usual_days: input.usualDays,
      login_linked: input.userId !== null,
      personal_tracking_enabled: values.personal_tracking_enabled,
      contracts: Object.fromEntries(
        input.contracts.map((contract) => [contract.year, contract.days]),
      ),
    },
  });

  revalidateDoctorPages();

  return {
    ok: true,
    message: input.id ? `${shortName} saved.` : `${shortName} added.`,
  };
}

function doctorSaveErrorMessage(error: { code?: string; message: string }) {
  // 23505 = unique violation: either the short name within the practice, or
  // the one-doctor-per-login rule.
  if (error.code !== "23505") {
    return error.message;
  }

  return error.message.includes("user_id")
    ? "That login is already linked to another doctor."
    : "Another doctor already uses that short name.";
}

export async function deleteDoctor(doctorId: string) {
  const currentProfile = await getCurrentProfile();

  if (!currentProfile || !canEditProduction(currentProfile.role)) {
    return {
      ok: false,
      message: "You do not have permission to manage the doctor roster.",
    };
  }

  const supabase = getSupabaseAdminClient();
  const { data: doctor, error: doctorError } = await supabase
    .from("doctors")
    .select("id,short_name,user_id")
    .eq("id", doctorId)
    .eq("practice_id", currentProfile.practiceId)
    .maybeSingle();

  if (doctorError) {
    return { ok: false, message: doctorError.message };
  }

  if (!doctor) {
    return { ok: false, message: "That doctor no longer exists." };
  }

  if (doctor.user_id) {
    return {
      ok: false,
      message: `${doctor.short_name} is linked to a login. Unlink it first if you really mean to remove them.`,
    };
  }

  // Deleting a doctor would cascade away their attendance history, so it is
  // only allowed while there is none. A doctor who has left gets a last day.
  const { count, error: countError } = await supabase
    .from("doctor_days")
    .select("id", { count: "exact", head: true })
    .eq("doctor_id", doctorId);

  if (countError) {
    return { ok: false, message: countError.message };
  }

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      message: `${doctor.short_name} has scheduled or worked days on record. Set a last day instead of removing them.`,
    };
  }

  // The same goes for their official production history.
  const { count: productionCount, error: productionError } = await supabase
    .from("doctor_monthly_production")
    .select("doctor_id", { count: "exact", head: true })
    .eq("doctor_id", doctorId);

  if (productionError) {
    return { ok: false, message: productionError.message };
  }

  if ((productionCount ?? 0) > 0) {
    return {
      ok: false,
      message: `${doctor.short_name} has monthly production on record. Set a last day instead of removing them.`,
    };
  }

  const { error } = await supabase
    .from("doctors")
    .delete()
    .eq("id", doctorId)
    .eq("practice_id", currentProfile.practiceId);

  if (error) {
    return { ok: false, message: error.message };
  }

  await logAuditEvent({
    practiceId: currentProfile.practiceId,
    actorUserId: currentProfile.userId,
    eventType: "doctor_removed",
    tableName: "doctors",
    recordId: doctorId,
    beforeData: { doctor: doctor.short_name },
  });

  revalidateDoctorPages();

  return { ok: true, message: `${doctor.short_name} removed.` };
}
