import { describe, expect, it } from "vitest";
import {
  adjustmentTotal,
  goalInForce,
  isGoalAdjustmentKind,
  monthRange,
  planAdjustment,
} from "@/lib/goal-adjustments";

describe("adjustmentTotal and goalInForce", () => {
  const adjustments = [
    { month: "2027-07", basis: "staff" as const, amount: 77_000 },
    { month: "2027-07", basis: "staff" as const, amount: -9_889.1 },
    { month: "2027-07", basis: "master" as const, amount: 77_000 },
    { month: "2027-08", basis: "staff" as const, amount: 77_000 },
  ];

  it("sums one month and one basis only", () => {
    expect(adjustmentTotal(adjustments, "2027-07", "staff")).toBe(67_110.9);
    expect(adjustmentTotal(adjustments, "2027-07", "master")).toBe(77_000);
    expect(adjustmentTotal(adjustments, "2027-09", "staff")).toBe(0);
  });

  it("adds without floating-point crumbs", () => {
    const tenths = Array.from({ length: 3 }, () => ({
      month: "2027-01",
      basis: "staff" as const,
      amount: 0.1,
    }));

    expect(adjustmentTotal(tenths, "2027-01", "staff")).toBe(0.3);
    expect(goalInForce(762_000.1, 0.2)).toBe(762_000.3);
  });
});

describe("monthRange", () => {
  it("lists months inclusive, across a year end", () => {
    expect(monthRange("2027-07", "2027-09")).toEqual([
      "2027-07",
      "2027-08",
      "2027-09",
    ]);
    expect(monthRange("2027-12", "2028-01")).toEqual(["2027-12", "2028-01"]);
    expect(monthRange("2027-07", "2027-07")).toEqual(["2027-07"]);
    expect(monthRange("2027-09", "2027-07")).toEqual([]);
  });
});

describe("isGoalAdjustmentKind", () => {
  it("accepts only the known kinds", () => {
    expect(isGoalAdjustmentKind("associate_step_up")).toBe(true);
    expect(isGoalAdjustmentKind("bonus")).toBe(false);
  });
});

describe("planAdjustment", () => {
  const goals = [
    { month: "2027-06", closed: true, staffGoal: 831_000, masterGoal: 870_000 },
    { month: "2027-07", closed: false, staffGoal: 762_000, masterGoal: 801_000 },
    { month: "2027-08", closed: false, staffGoal: 831_000, masterGoal: 873_000 },
    { month: "2027-09", closed: false, staffGoal: 789_000 },
    { month: "2028-01", closed: false, staffGoal: 700_000 },
  ];
  const base = { goals, lockedYears: ["2027"] };

  it("creates one row per month and basis", () => {
    const plan = planAdjustment({
      ...base,
      months: ["2027-07", "2027-08"],
      bases: ["staff", "master"],
      amount: 77_000,
    });

    expect(plan).toEqual({
      ok: true,
      rows: [
        { month: "2027-07", basis: "staff", amount: 77_000 },
        { month: "2027-07", basis: "master", amount: 77_000 },
        { month: "2027-08", basis: "staff", amount: 77_000 },
        { month: "2027-08", basis: "master", amount: 77_000 },
      ],
    });
  });

  it("refuses a year whose goals are not locked", () => {
    const plan = planAdjustment({
      ...base,
      months: ["2028-01"],
      bases: ["staff"],
      amount: 5_000,
    });

    expect(plan).toMatchObject({ ok: false });
    expect(plan.ok ? "" : plan.message).toContain("not locked yet");
  });

  it("refuses a closed month, a missing month and a missing master goal", () => {
    const closed = planAdjustment({ ...base, months: ["2027-06"], bases: ["staff"], amount: 1 });
    const missing = planAdjustment({ ...base, months: ["2027-11"], bases: ["staff"], amount: 1 });
    const noMaster = planAdjustment({ ...base, months: ["2027-09"], bases: ["master"], amount: 1 });

    expect(closed.ok ? "" : closed.message).toContain("closed");
    expect(missing.ok ? "" : missing.message).toContain("not set up");
    expect(noMaster.ok ? "" : noMaster.message).toContain("no master goal");
  });

  it("refuses to take a goal below zero, but allows exactly zero", () => {
    const tooFar = planAdjustment({ ...base, months: ["2027-07"], bases: ["staff"], amount: -762_000.01 });
    const toZero = planAdjustment({ ...base, months: ["2027-07"], bases: ["staff"], amount: -762_000 });

    expect(tooFar.ok).toBe(false);
    expect(toZero.ok).toBe(true);
  });

  it("refuses a zero amount, no months and no basis", () => {
    expect(planAdjustment({ ...base, months: ["2027-07"], bases: ["staff"], amount: 0 }).ok).toBe(false);
    expect(planAdjustment({ ...base, months: [], bases: ["staff"], amount: 5 }).ok).toBe(false);
    expect(planAdjustment({ ...base, months: ["2027-07"], bases: [], amount: 5 }).ok).toBe(false);
  });

  it("refuses the whole request when any month in the range fails", () => {
    // July is fine but June is closed: nothing should be planned.
    const plan = planAdjustment({
      ...base,
      months: ["2027-06", "2027-07"],
      bases: ["staff"],
      amount: 77_000,
    });

    expect(plan.ok).toBe(false);
  });
});
