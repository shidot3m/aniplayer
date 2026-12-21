import { useEffect, useState } from "react";
import { catalogApi } from "@/features/catalog";
import type { FranchiseItem } from "@/shared/types";

/** A Release's Franchises, already ordered by the catalog gateway. */
export function useFranchises(releaseId: number) {
  const [franchises, setFranchises] = useState<FranchiseItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    catalogApi
      .getReleaseFranchises(releaseId)
      .then((data) => {
        if (isMounted) setFranchises(data);
      })
      .catch((e) => {
        console.error("Failed to load franchises:", e);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [releaseId]);

  return { franchises, isLoading };
}
