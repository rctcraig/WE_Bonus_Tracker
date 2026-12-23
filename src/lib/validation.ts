export function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// Reads a dollar figure as typed or pasted from a report: "$164,631",
// "164631.50", " 1,548 ". Blank is null (no figure); anything that is not a
// plain non-negative amount is "invalid".
export function parseMoneyInput(value: string): number | null | "invalid" {
  const cleaned = value.replace(/[$,\s]/g, "");

  if (cleaned === "") {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return "invalid";
  }

  return Number(cleaned);
}
