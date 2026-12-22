import { cache } from "react";
import type { CurrentProfile } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type MyDoctor = {
  id: string;
  fullName: string;
  shortName: string;
  firstDay?: string;
  lastDay?: string;
  personalTrackingEnabled: boolean;
  // Contracted days keyed by year.
  contractedDays: Record<string, number>;
};

// The roster doctor the signed-in user is linked to, if any. Nothing here is
// private: it is the user's own roster record.
export const getMyDoctor = cache(
  async (profile: CurrentProfile): Promise<MyDoctor | null> => {
    const supabase = getSupabaseAdminClient();
    const { data: doctor, error } = await supabase
      .from("doctors")
      .select("id,full_name,short_name,first_day,last_day,personal_tracking_enabled")
      .eq("practice_id", profile.practiceId)
      .eq("user_id", profile.userId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!doctor) {
      return null;
    }

    const { data: contracts, error: contractError } = await supabase
      .from("doctor_contracts")
      .select("year,contracted_days")
      .eq("doctor_id", doctor.id);

    if (contractError) {
      throw new Error(contractError.message);
    }

    return {
      id: doctor.id,
      fullName: doctor.full_name,
      shortName: doctor.short_name,
      firstDay: doctor.first_day ?? undefined,
      lastDay: doctor.last_day ?? undefined,
      personalTrackingEnabled: doctor.personal_tracking_enabled,
      contractedDays: Object.fromEntries(
        (contracts ?? []).map((contract) => [
          String(contract.year),
          Number(contract.contracted_days),
        ]),
      ),
    };
  },
);
