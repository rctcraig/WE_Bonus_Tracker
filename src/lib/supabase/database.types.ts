export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      practices: {
        Row: {
          id: string;
          slug: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          user_id: string;
          practice_id: string;
          full_name: string;
          role: "admin" | "manager" | "doctor" | "leadership" | "staff";
          notifications_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          practice_id: string;
          full_name: string;
          role?: "admin" | "manager" | "doctor" | "leadership" | "staff";
          notifications_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      monthly_goals: {
        Row: {
          id: string;
          practice_id: string;
          month: string;
          s1p_goal: number;
          historical_adjusted_actual: number | null;
          official_s1p_actual: number | null;
          closed: boolean;
          profitability_status: "unknown" | "favorable" | "unfavorable";
          close_note: string | null;
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          month: string;
          s1p_goal: number;
          historical_adjusted_actual?: number | null;
          official_s1p_actual?: number | null;
          closed?: boolean;
          profitability_status?: "unknown" | "favorable" | "unfavorable";
          close_note?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["monthly_goals"]["Insert"]>;
        Relationships: [];
      };
      master_goals: {
        Row: {
          id: string;
          practice_id: string;
          month: string;
          amount: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          month: string;
          amount: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["master_goals"]["Insert"]>;
        Relationships: [];
      };
      budget_years: {
        Row: {
          id: string;
          practice_id: string;
          year: number;
          target_mth_doctor_day: number;
          target_friday_doctor_day: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          year: number;
          target_mth_doctor_day: number;
          target_friday_doctor_day: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["budget_years"]["Insert"]>;
        Relationships: [];
      };
      month_plans: {
        Row: {
          id: string;
          practice_id: string;
          month: string;
          avg_mth_doctor_day: number;
          avg_friday_doctor_day: number;
          planned_workday_count: number;
          tracks_doctors: boolean;
          setup_locked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          month: string;
          avg_mth_doctor_day?: number;
          avg_friday_doctor_day?: number;
          planned_workday_count: number;
          tracks_doctors?: boolean;
          setup_locked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["month_plans"]["Insert"]>;
        Relationships: [];
      };
      schedule_days: {
        Row: {
          id: string;
          month_plan_id: string;
          work_date: string;
          day_type: "mth" | "friday";
          doctors: number;
          original_doctors: number;
          change_reason: string | null;
          attendance_confirmed_at: string | null;
          attendance_confirmed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          month_plan_id: string;
          work_date: string;
          day_type: "mth" | "friday";
          doctors: number;
          original_doctors: number;
          change_reason?: string | null;
          attendance_confirmed_at?: string | null;
          attendance_confirmed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["schedule_days"]["Insert"]>;
        Relationships: [];
      };
      doctors: {
        Row: {
          id: string;
          practice_id: string;
          full_name: string;
          short_name: string;
          sort_order: number;
          first_day: string | null;
          last_day: string | null;
          usual_mon: number;
          usual_tue: number;
          usual_wed: number;
          usual_thu: number;
          usual_fri: number;
          user_id: string | null;
          personal_tracking_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          full_name: string;
          short_name: string;
          sort_order?: number;
          first_day?: string | null;
          last_day?: string | null;
          usual_mon?: number;
          usual_tue?: number;
          usual_wed?: number;
          usual_thu?: number;
          usual_fri?: number;
          user_id?: string | null;
          personal_tracking_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["doctors"]["Insert"]>;
        Relationships: [];
      };
      goal_locks: {
        Row: {
          practice_id: string;
          year: number;
          locked_at: string;
          locked_by: string | null;
        };
        Insert: {
          practice_id: string;
          year: number;
          locked_at?: string;
          locked_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["goal_locks"]["Insert"]>;
        Relationships: [];
      };
      goal_adjustments: {
        Row: {
          id: string;
          practice_id: string;
          month: string;
          basis: "staff" | "master";
          amount: number;
          kind: "associate_step_up" | "contract_change" | "correction" | "other";
          reason: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          month: string;
          basis: "staff" | "master";
          amount: number;
          kind: "associate_step_up" | "contract_change" | "correction" | "other";
          reason: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["goal_adjustments"]["Insert"]
        >;
        Relationships: [];
      };
      doctor_monthly_production: {
        Row: {
          doctor_id: string;
          practice_id: string;
          month: string;
          amount: number;
          entered_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          doctor_id: string;
          practice_id: string;
          month: string;
          amount: number;
          entered_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["doctor_monthly_production"]["Insert"]
        >;
        Relationships: [];
      };
      private_daily_production: {
        Row: {
          user_id: string;
          work_date: string;
          amount: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          work_date: string;
          amount: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["private_daily_production"]["Insert"]
        >;
        Relationships: [];
      };
      private_monthly_production: {
        Row: {
          user_id: string;
          month: string;
          amount: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          month: string;
          amount: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["private_monthly_production"]["Insert"]
        >;
        Relationships: [];
      };
      private_goals: {
        Row: {
          user_id: string;
          year: number;
          staff_goal: number | null;
          master_goal: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          year: number;
          staff_goal?: number | null;
          master_goal?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["private_goals"]["Insert"]>;
        Relationships: [];
      };
      doctor_contracts: {
        Row: {
          doctor_id: string;
          year: number;
          contracted_days: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          doctor_id: string;
          year: number;
          contracted_days: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["doctor_contracts"]["Insert"]
        >;
        Relationships: [];
      };
      doctor_days: {
        Row: {
          id: string;
          practice_id: string;
          doctor_id: string;
          work_date: string;
          scheduled: number;
          worked: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          doctor_id: string;
          work_date: string;
          scheduled?: number;
          worked?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["doctor_days"]["Insert"]>;
        Relationships: [];
      };
      production_entries: {
        Row: {
          id: string;
          practice_id: string;
          work_date: string;
          total_production: number;
          credit_adjustments: number;
          adjusted_production: number;
          note: string | null;
          entered_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          work_date: string;
          total_production: number;
          credit_adjustments?: number;
          note?: string | null;
          entered_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["production_entries"]["Insert"]
        >;
        Relationships: [];
      };
      bonus_tiers: {
        Row: {
          id: string;
          practice_id: string;
          threshold_pct: number;
          amount: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          threshold_pct: number;
          amount: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["bonus_tiers"]["Insert"]>;
        Relationships: [];
      };
      drive_for_nine_campaigns: {
        Row: {
          id: string;
          practice_id: string;
          month: string;
          active: boolean;
          qualification_pct: number;
          result:
            | "not_active"
            | "not_qualified"
            | "qualified_pending"
            | "won"
            | "not_selected";
          official_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          month: string;
          active?: boolean;
          qualification_pct?: number;
          result?:
            | "not_active"
            | "not_qualified"
            | "qualified_pending"
            | "won"
            | "not_selected";
          official_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["drive_for_nine_campaigns"]["Insert"]
        >;
        Relationships: [];
      };
      notification_settings: {
        Row: {
          practice_id: string;
          missing_entry_reminder_time: string;
          monday_summary_time: string;
          notify_staff: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          practice_id: string;
          missing_entry_reminder_time?: string;
          monday_summary_time?: string;
          notify_staff?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["notification_settings"]["Insert"]
        >;
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          subscription: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          subscription: Json;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["push_subscriptions"]["Insert"]
        >;
        Relationships: [];
      };
      audit_events: {
        Row: {
          id: string;
          practice_id: string;
          actor_user_id: string | null;
          event_type: string;
          table_name: string;
          record_id: string | null;
          reason: string | null;
          before_data: Json | null;
          after_data: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          practice_id: string;
          actor_user_id?: string | null;
          event_type: string;
          table_name: string;
          record_id?: string | null;
          reason?: string | null;
          before_data?: Json | null;
          after_data?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["audit_events"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
