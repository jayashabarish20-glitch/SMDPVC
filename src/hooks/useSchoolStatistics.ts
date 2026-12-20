import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchPublicSchoolStatistics,
  subscribeSchoolStatisticsUpdated,
  type SchoolStatistics,
  type SchoolStatSection,
} from "../services/schoolStatisticsApi";

export function useSchoolStatistics(
  schoolSection: SchoolStatSection,
  enabled = true,
) {
  const [statistics, setStatistics] = useState<SchoolStatistics | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadStatistics = useCallback(async () => {
    if (!enabled) {
      setStatistics(null);
      setLoading(false);
      setError(null);
      return;
    }

    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicSchoolStatistics(schoolSection);
      if (seq === requestSeqRef.current) {
        setStatistics(data);
        setError(null);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load school statistics.",
        );
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, schoolSection]);

  useEffect(() => {
    setStatistics(null);
    void loadStatistics();
    if (!enabled) return undefined;
    return subscribeSchoolStatisticsUpdated(() => {
      void loadStatistics();
    });
  }, [enabled, loadStatistics]);

  return {
    statistics,
    loading,
    error,
    reload: loadStatistics,
  };
}
