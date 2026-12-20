import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchPublicSchoolMembers,
  subscribeSchoolMembersUpdated,
  type SchoolMember,
} from "../services/schoolMembersApi";

export function useSchoolMembers() {
  const [members, setMembers] = useState<SchoolMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicSchoolMembers();
      if (seq !== requestSeqRef.current) return;
      setMembers(data);
      setError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setMembers([]);
      setError(
        err instanceof Error ? err.message : "Failed to load Members",
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeSchoolMembersUpdated(() => {
      void load();
    });
  }, [load]);

  return { members, loading, error, reload: load };
}
