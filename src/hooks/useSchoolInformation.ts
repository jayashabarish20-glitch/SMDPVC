import { useCallback, useEffect, useRef, useState } from "react";
import {
  EMPTY_SCHOOL_INFORMATION,
  fetchPublicSchoolInformation,
  subscribeSchoolInformationUpdated,
  type SchoolInformationData,
  type SchoolInfoSectionKey,
} from "../services/schoolInformationApi";

export function useSchoolInformation(
  schoolSection: SchoolInfoSectionKey,
  enabled = true,
) {
  const [info, setInfo] = useState<SchoolInformationData | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadInfo = useCallback(async () => {
    if (!enabled) {
      setInfo(null);
      setLoading(false);
      setError(null);
      return;
    }

    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicSchoolInformation(schoolSection);
      if (seq === requestSeqRef.current) {
        setInfo(data);
        setError(null);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load school information.",
        );
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, schoolSection]);

  useEffect(() => {
    setInfo(null);
    void loadInfo();
    if (!enabled) return undefined;
    return subscribeSchoolInformationUpdated((updatedSection) => {
      if (!updatedSection || updatedSection === schoolSection) {
        void loadInfo();
      }
    });
  }, [enabled, loadInfo, schoolSection]);

  return {
    info: info ?? EMPTY_SCHOOL_INFORMATION,
    hasLoaded: info !== null,
    loading,
    error,
    reload: loadInfo,
  };
}
