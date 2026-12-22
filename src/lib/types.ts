export type Role = "admin" | "manager" | "doctor" | "leadership" | "staff";

export type DayType = "mth" | "friday";

export type ProfitabilityStatus = "unknown" | "favorable" | "unfavorable";

export type DriveForNineResult =
  | "not_active"
  | "not_qualified"
  | "qualified_pending"
  | "won"
  | "not_selected";

export type BonusTier = {
  thresholdPct: number;
  amount: number;
};

export type MonthlyGoal = {
  month: string;
  label: string;
  // The goal the staff bonus is paid on (stored as monthly_goals.s1p_goal).
  staffGoal: number;
  // S1P's board budget for the month. Only present for viewers allowed to see
  // it, and only once it has been entered.
  masterGoal?: number;
  // staffGoal and masterGoal are the goals in force: the original budget plus
  // any logged adjustments. These are the originals as stored, set whenever
  // the goal was loaded from the database.
  baseStaffGoal?: number;
  baseMasterGoal?: number;
  closed: boolean;
  profitabilityStatus?: ProfitabilityStatus;
  officialS1PActual?: number;
  historicalAdjustedActual?: number;
  closeNote?: string;
  closedAt?: string;
};

export type GoalBasis = "staff" | "master";

export type GoalAdjustmentKind =
  | "associate_step_up"
  | "contract_change"
  | "correction"
  | "other";

// A logged change to one month's goal after the year's goals were locked.
export type GoalAdjustment = {
  id: string;
  month: string;
  basis: GoalBasis;
  // Signed change to that month's goal.
  amount: number;
  kind: GoalAdjustmentKind;
  reason: string;
  createdAt: string;
};

export type DriveForNineCampaign = {
  month: string;
  active: boolean;
  qualificationPct: number;
  result: DriveForNineResult;
};

export type ScheduleDay = {
  date: string;
  dayType: DayType;
  doctors: number;
  originalDoctors?: number;
  changeReason?: string;
  // True once the doctors who actually worked were confirmed at entry.
  attendanceConfirmed?: boolean;
};

// A doctor is in for a full day, a half day, or not at all.
export type DoctorFraction = 0 | 0.5 | 1;

export type Doctor = {
  id: string;
  fullName: string;
  shortName: string;
  sortOrder: number;
  // Inclusive working range; undefined means open-ended.
  firstDay?: string;
  lastDay?: string;
  // Usual week, Monday to Friday, used to pre-fill a new month's plan.
  usualDays: [
    DoctorFraction,
    DoctorFraction,
    DoctorFraction,
    DoctorFraction,
    DoctorFraction,
  ];
  // Contracted days keyed by year, e.g. { "2027": 200 }.
  contractedDays: Record<string, number>;
  // The login this doctor signs in with, if one is linked.
  linkedUserId?: string;
  // Whether that login may keep private production figures ("My numbers").
  personalTrackingEnabled?: boolean;
};

export type DoctorDay = {
  doctorId: string;
  date: string;
  scheduled: DoctorFraction;
  // Undefined until the day's attendance is confirmed.
  worked?: DoctorFraction;
};

export type MonthPlan = {
  month: string;
  // True when the month is planned doctor by doctor rather than by headcount.
  tracksDoctors: boolean;
  plannedWorkdayCount: number;
  plannedProductionDates: string[];
  avgMthDoctorDay: number;
  avgFridayDoctorDay: number;
  scheduledDays: ScheduleDay[];
};

export type ProductionEntry = {
  date: string;
  totalProduction: number;
  creditAdjustments: number;
  note?: string;
};

export type Quarter = {
  label: string;
  months: string[];
  profitabilityStatus: ProfitabilityStatus;
};

export type AppUser = {
  name: string;
  role: Role;
  notificationEligible: boolean;
};
