import { describe, expect, it } from "vitest";
import { doctorPaces, weekdaysBetween } from "@/lib/doctor-pace";
import type { Doctor, DoctorDay } from "@/lib/types";

function doctor(id: string, overrides: Partial<Doctor> = {}): Doctor {
  return {
    id,
    fullName: `Doctor ${id}`,
    shortName: id,
    sortOrder: 0,
    usualDays: [1, 1, 1, 1, 0],
    contractedDays: {},
    ...overrides,
  };
}

describe("weekdaysBetween", () => {
  it("counts Monday to Friday inclusive", () => {
    // Mon Jan 4 through Fri Jan 8, 2027.
    expect(weekdaysBetween("2027-01-04", "2027-01-08")).toBe(5);
    // Through the weekend adds nothing.
    expect(weekdaysBetween("2027-01-04", "2027-01-10")).toBe(5);
    expect(weekdaysBetween("2027-01-09", "2027-01-10")).toBe(0);
  });

  it("counts a full year", () => {
    // 2027 starts and ends on a Friday: 52 weeks x 5 plus one extra Friday.
    expect(weekdaysBetween("2027-01-01", "2027-12-31")).toBe(261);
  });

  it("is zero when the range is backwards", () => {
    expect(weekdaysBetween("2027-02-01", "2027-01-01")).toBe(0);
  });
});

describe("doctorPaces", () => {
  const a = doctor("a", { sortOrder: 1, contractedDays: { "2027": 261 } });
  const b = doctor("b", { sortOrder: 2, contractedDays: { "2027": 200 } });
  const days: DoctorDay[] = [
    { doctorId: "a", date: "2027-01-04", scheduled: 1, worked: 1 },
    { doctorId: "a", date: "2027-01-05", scheduled: 1, worked: 0.5 },
    { doctorId: "a", date: "2027-01-06", scheduled: 1, worked: 1 },
    // Scheduled later, not confirmed.
    { doctorId: "a", date: "2027-01-11", scheduled: 1 },
    { doctorId: "a", date: "2027-01-12", scheduled: 0.5 },
    { doctorId: "b", date: "2027-01-04", scheduled: 1, worked: 0 },
    // Last year's rows must not leak in.
    { doctorId: "a", date: "2026-12-30", scheduled: 1, worked: 1 },
  ];

  it("measures pace through the last confirmed day", () => {
    const { asOf, paces } = doctorPaces([b, a], days, "2027");

    expect(asOf).toBe("2027-01-06");
    expect(paces.map((pace) => pace.doctor.id)).toEqual(["a", "b"]);

    const [paceA, paceB] = paces;

    // Jan 1 (Fri) and Jan 4-6 are the 4 weekdays elapsed. A contract of 261
    // over 261 weekdays is one day per weekday, so 4 expected.
    expect(paceA.worked).toBe(2.5);
    expect(paceA.scheduledAhead).toBe(1.5);
    expect(paceA.expectedToDate).toBeCloseTo(4, 10);
    expect(paceA.difference).toBeCloseTo(-1.5, 10);
    expect(paceB.worked).toBe(0);
    expect(paceB.expectedToDate).toBeCloseTo((200 * 4) / 261, 10);
  });

  it("spreads a contract over only the part of the year a doctor is here", () => {
    const starter = doctor("s", {
      firstDay: "2027-07-01",
      contractedDays: { "2027": 100 },
    });
    const starterDays: DoctorDay[] = [
      { doctorId: "s", date: "2027-07-01", scheduled: 1, worked: 1 },
      { doctorId: "s", date: "2027-07-02", scheduled: 1, worked: 1 },
    ];
    const { paces } = doctorPaces([starter], starterDays, "2027");
    const total = weekdaysBetween("2027-07-01", "2027-12-31");

    expect(paces[0].expectedToDate).toBeCloseTo((100 * 2) / total, 10);
    expect(paces[0].difference).toBeCloseTo(2 - 200 / total, 10);
  });

  it("stops expecting days after a doctor's last day", () => {
    const leaver = doctor("l", {
      lastDay: "2027-01-05",
      contractedDays: { "2027": 3 },
    });
    const { paces } = doctorPaces(
      [leaver, a],
      [...days, { doctorId: "l", date: "2027-01-04", scheduled: 1, worked: 1 }],
      "2027",
    );
    const pace = paces.find((item) => item.doctor.id === "l");

    // Their whole contract (Jan 1, 4, 5) has elapsed by the Jan 6 as-of date.
    expect(pace?.expectedToDate).toBeCloseTo(3, 10);
    expect(pace?.difference).toBeCloseTo(-2, 10);
  });

  it("reports days without a pace when no contract is entered", () => {
    const { paces } = doctorPaces([doctor("a")], days, "2027");

    expect(paces[0]).toMatchObject({ worked: 2.5, scheduledAhead: 1.5 });
    expect(paces[0].contracted).toBeUndefined();
    expect(paces[0].difference).toBeUndefined();
  });

  it("leaves out doctors with nothing on record for the year", () => {
    const { asOf, paces } = doctorPaces([doctor("z")], [], "2027");

    expect(asOf).toBeUndefined();
    expect(paces).toEqual([]);
  });
});
