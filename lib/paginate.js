function paginate({ total, perPage, page }) {
  const size =
    Number.isFinite(perPage) && perPage >= 1 ? Math.floor(perPage) : 1;
  const totalPages = Math.ceil(total / size);

  let currentPage = parseInt(page, 10);
  if (Number.isNaN(currentPage) || currentPage < 1) currentPage = 1;

  const outOfRange = currentPage > Math.max(totalPages, 1);

  const startIndex = (currentPage - 1) * size;

  return {
    currentPage,
    totalPages,
    startIndex,
    outOfRange,
    hasPreviousPage: currentPage > 1,
    hasNextPage: currentPage < totalPages,
  };
}

module.exports = { paginate };
