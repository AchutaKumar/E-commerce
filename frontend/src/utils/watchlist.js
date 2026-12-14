export const WATCHLIST_EVENT = 'loyalkart:watchlist-updated';

export const getWatchlist = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem('watchlist') || '[]');
    return Array.isArray(parsed) ? parsed.map((id) => Number(id)).filter(Boolean) : [];
  } catch {
    return [];
  }
};

export const isInWatchlist = (productId) => {
  const id = Number(productId);
  return getWatchlist().includes(id);
};

export const setWatchlist = (ids) => {
  const uniqueIds = [...new Set(ids.map((id) => Number(id)).filter(Boolean))];
  localStorage.setItem('watchlist', JSON.stringify(uniqueIds));
  window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT, { detail: uniqueIds }));
  return uniqueIds;
};

export const toggleWatchlistItem = (productId) => {
  const id = Number(productId);
  const current = getWatchlist();
  const exists = current.includes(id);
  const next = exists ? current.filter((item) => item !== id) : [...current, id];
  setWatchlist(next);
  return !exists;
};

export const clearWatchlist = () => {
  setWatchlist([]);
};

