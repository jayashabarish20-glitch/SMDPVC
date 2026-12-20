import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchPublicTeachers,
  subscribeTeachersUpdated,
  type Teacher,
  type TeacherSchoolSection,
} from "../services/teachersApi";

export function useTeachers(
  schoolSection: TeacherSchoolSection,
  enabled = true,
) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadTeachers = useCallback(async () => {
    if (!enabled) {
      setTeachers([]);
      setLoading(false);
      setError(null);
      return;
    }

    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicTeachers(schoolSection);
      if (seq === requestSeqRef.current) {
        setTeachers(data);
        setError(null);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(
          err instanceof Error ? err.message : "Failed to load teachers.",
        );
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, schoolSection]);

  useEffect(() => {
    setTeachers([]);
    void loadTeachers();
    if (!enabled) return undefined;
    return subscribeTeachersUpdated(() => {
      void loadTeachers();
    });
  }, [enabled, loadTeachers]);

  return {
    teachers,
    loading,
    error,
    reload: loadTeachers,
  };
}
