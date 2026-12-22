// PostgREST caps a single response (1,000 rows by default), and it does so
// silently: a query that outgrows the cap just comes back short. Daily tables
// grow by a few hundred rows a year, so they are read in pages until the
// server's own exact count says everything has arrived.

export const FETCH_PAGE_SIZE = 1000;

type PageResult<Row> = {
  data: Row[] | null;
  error: { message: string } | null;
  count: number | null;
};

/**
 * Reads every row of a query by requesting consecutive ranges.
 *
 * `fetchPage` must apply a stable order and `.range(from, to)`, and should ask
 * for `{ count: "exact" }` so the loop can stop without an extra empty request.
 * The next range starts at the number of rows actually received, so a server
 * cap smaller than the page size still yields every row.
 */
export async function fetchAllRows<Row>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<Row>>,
): Promise<Row[]> {
  const rows: Row[] = [];

  for (;;) {
    const { data, error, count } = await fetchPage(
      rows.length,
      rows.length + FETCH_PAGE_SIZE - 1,
    );

    if (error) {
      throw new Error(error.message);
    }

    const page = data ?? [];
    rows.push(...page);

    if (page.length === 0 || (count !== null && rows.length >= count)) {
      return rows;
    }
  }
}
