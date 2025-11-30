const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

/**
 * Safely parse pagination params with sensible defaults and caps.
 */
function parsePagination(query = {}) {
  const page = Math.max(parseInt(query.page || DEFAULT_PAGE, 10) || DEFAULT_PAGE, 1);
  const requestedPageSize = parseInt(query.pageSize || DEFAULT_PAGE_SIZE, 10) || DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(Math.max(requestedPageSize, 1), MAX_PAGE_SIZE);
  const skip = (page - 1) * pageSize;

  return { page, pageSize, skip, take: pageSize };
}

/**
 * Build Prisma orderBy from query with an allowlist of fields.
 */
function buildOrderBy(query = {}, allowedFields = [], fallback) {
  const sortBy = query.sortBy;
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  if (sortBy && allowedFields.includes(sortBy)) {
    return { [sortBy]: sortOrder };
  }

  return fallback || { createdAt: 'desc' };
}

/**
 * Create a case-insensitive OR search across simple/nested string fields.
 * Field paths can include relations using dot notation (e.g. "membership.user.email").
 */
function buildSearchFilter(searchTerm, fields = []) {
  const term = typeof searchTerm === 'string' ? searchTerm.trim() : '';
  if (!term) return null;

  const makeCondition = (path) =>
    path
      .split('.')
      .reverse()
      .reduce((acc, key) => ({ [key]: acc }), { contains: term, mode: 'insensitive' });

  return { OR: fields.map(makeCondition) };
}

module.exports = {
  parsePagination,
  buildOrderBy,
  buildSearchFilter,
};
