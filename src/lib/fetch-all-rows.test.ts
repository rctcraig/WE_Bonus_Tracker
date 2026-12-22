import { describe, expect, it } from "vitest";
import { FETCH_PAGE_SIZE, fetchAllRows } from "@/lib/fetch-all-rows";

// Stands in for a PostgREST table: serves the requested range, optionally
// capped the way a server-side max-rows setting would cap it.
function fakeTable(
  total: number,
  { serverCap = Infinity, reportCount = true } = {},
) {
  const all = Array.from({ length: total }, (_, index) => index);
  const requests: Array<[number, number]> = [];

  return {
    requests,
    fetchPage: async (from: number, to: number) => {
      requests.push([from, to]);
      const end = Math.min(to + 1, from + serverCap);

      return {
        data: all.slice(from, end),
        error: null,
        count: reportCount ? total : null,
      };
    },
  };
}

describe("fetchAllRows", () => {
  it("returns a small table in one request", async () => {
    const table = fakeTable(250);

    expect(await fetchAllRows(table.fetchPage)).toHaveLength(250);
    expect(table.requests).toEqual([[0, FETCH_PAGE_SIZE - 1]]);
  });

  it("keeps paging past the first page until the count is reached", async () => {
    const table = fakeTable(2350);
    const rows = await fetchAllRows(table.fetchPage);

    expect(rows).toHaveLength(2350);
    expect(rows.at(-1)).toBe(2349);
    expect(new Set(rows).size).toBe(2350);
    expect(table.requests).toHaveLength(3);
  });

  it("still gets every row when the server caps pages below the page size", async () => {
    const table = fakeTable(1200, { serverCap: 500 });
    const rows = await fetchAllRows(table.fetchPage);

    expect(rows).toHaveLength(1200);
    expect(new Set(rows).size).toBe(1200);
  });

  it("pages until an empty response when no count is reported", async () => {
    const table = fakeTable(1500, { reportCount: false });

    expect(await fetchAllRows(table.fetchPage)).toHaveLength(1500);
    expect(table.requests).toHaveLength(3);
  });

  it("returns an empty list for an empty table", async () => {
    const table = fakeTable(0);

    expect(await fetchAllRows(table.fetchPage)).toEqual([]);
    expect(table.requests).toHaveLength(1);
  });

  it("throws the query error instead of returning partial data", async () => {
    await expect(
      fetchAllRows(async () => ({
        data: null,
        error: { message: "permission denied" },
        count: null,
      })),
    ).rejects.toThrow("permission denied");
  });
});
