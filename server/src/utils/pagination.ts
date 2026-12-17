export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
}

export function parsePagination(query: Record<string, unknown>, defaultLimit = 25, maxLimit = 100): PaginationParams {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), maxLimit) : defaultLimit;
  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  pagination: PaginationParams
) {
  return {
    items,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
      hasMore: pagination.offset + items.length < total,
    },
  };
}
