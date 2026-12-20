import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminInfrastructure,
  fetchPublicInfrastructure,
  type InfrastructureOverview,
} from "../services/infrastructureContentApi";

const EMPTY_OVERVIEW: InfrastructureOverview = {
  classes: {
    id: null,
    title: "Classes",
    description: "",
    photos: [],
  },
  laboratories: [],
};

/**
 * Loads dynamic Infrastructure data (Classes and Laboratories) from FastAPI.
 */
export function useInfrastructureGallery(mode: "public" | "admin" = "public") {
  const [data, setData] = useState<InfrastructureOverview>(EMPTY_OVERVIEW);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const next =
        mode === "admin"
          ? await fetchAdminInfrastructure()
          : await fetchPublicInfrastructure();
      setData(next);
      setError(null);
    } catch (cause) {
      console.error("Failed to load infrastructure:", cause);
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load infrastructure information.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    classes: data.classes,
    laboratories: data.laboratories,
    isLoading,
    error,
    reload,
  };
}
