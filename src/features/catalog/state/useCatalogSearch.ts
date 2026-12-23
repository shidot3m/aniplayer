import { useCallback, useEffect, useRef } from "react";
import { useCatalogStore } from "./catalogStore";

/**
 * The behavior of the Header search field: the query lives in the catalog store,
 * and while the search screen is open the Catalog gateway is asked once typing
 * settles. The field itself is chrome and owns no query state.
 */
export function useCatalogSearch(active: boolean) {
  const query = useCatalogStore((state) => state.searchQuery);
  const setQuery = useCatalogStore((state) => state.setSearchQuery);
  const performSearch = useCatalogStore((state) => state.performSearch);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!active) return;
    timer.current = setTimeout(() => performSearch(query.trim()), 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [active, query, performSearch]);

  const searchNow = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    performSearch(query.trim());
  }, [performSearch, query]);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setQuery("");
    performSearch("");
  }, [performSearch, setQuery]);

  return { query, setQuery, searchNow, clear };
}
