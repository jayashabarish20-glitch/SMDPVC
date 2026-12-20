import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchPublicSocietyMembers,
  subscribeSocietyMembersUpdated,
  type SocietyMember,
} from "../services/societyMembersApi";

export function useSocietyMembers() {
  const [members, setMembers] = useState<SocietyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicSocietyMembers();
      if (seq !== requestSeqRef.current) return;
      setMembers(data);
      setError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setMembers([]);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Society Members",
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeSocietyMembersUpdated(() => {
      void load();
    });
  }, [load]);

  return { members, loading, error, reload: load };
}
