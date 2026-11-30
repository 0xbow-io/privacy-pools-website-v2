/** Page bounds for a filtered transaction history. End is exclusive for slicing. */
export const MY_POOLS_PAGE_SIZE = 10;
export function transactionPage(total: number, requestedPage: number, pageSize = MY_POOLS_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(requestedPage, pages));
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  return { page, pages, start, end, first: total ? start + 1 : 0, hasPrevious: page > 1, hasNext: page < pages };
}
