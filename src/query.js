function filterItems(items, { category, minPrice, maxPrice } = {}) {
  return items.filter((item) => {
    if (category !== undefined && item.category !== category) {
      return false;
    }
    if (minPrice !== undefined && item.price < minPrice) {
      return false;
    }
    if (maxPrice !== undefined && item.price > maxPrice) {
      return false;
    }
    return true;
  });
}

function groupCount(items, field) {
  const counts = {};

  for (const item of items) {
    let key;
    if (field === 'category') {
      key = item.category;
    } else if (field === 'year') {
      key = String(item.date).slice(0, 4);
    } else {
      throw new Error(`Unsupported group field: ${field}`);
    }

    counts[key] = (counts[key] || 0) + 1;
  }

  return counts;
}

function stats(items) {
  if (items.length === 0) {
    return {
      count: 0,
      totalQuantity: 0,
      totalValue: 0,
      avgPrice: 0,
      minPrice: null,
      maxPrice: null,
    };
  }

  let totalQuantity = 0;
  let totalValue = 0;
  let priceSum = 0;
  let minPrice = Infinity;
  let maxPrice = -Infinity;

  for (const item of items) {
    totalQuantity += item.quantity;
    totalValue += item.price * item.quantity;
    priceSum += item.price;
    if (item.price < minPrice) minPrice = item.price;
    if (item.price > maxPrice) maxPrice = item.price;
  }

  return {
    count: items.length,
    totalQuantity,
    totalValue: Number(totalValue.toFixed(2)),
    avgPrice: Number((priceSum / items.length).toFixed(2)),
    minPrice,
    maxPrice,
  };
}

function topN(items, n, field = 'price') {
  return [...items]
    .sort((a, b) => {
      if (b[field] !== a[field]) {
        return b[field] - a[field];
      }
      return a.id - b.id;
    })
    .slice(0, n);
}

module.exports = {
  filterItems,
  groupCount,
  stats,
  topN,
};
