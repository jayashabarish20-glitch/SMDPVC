import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchPublicSchoolLandDonors,
  subscribeSchoolLandDonorsUpdated,
  type SchoolLandDonor,
} from "../services/schoolLandDonorsApi";

export function useSchoolLandDonors() {
  const [donors, setDonors] = useState<SchoolLandDonor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchPublicSchoolLandDonors();
      if (seq !== requestSeqRef.current) return;
      setDonors(data);
      setError(null);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setDonors([]);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load School Land Donors",
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeSchoolLandDonorsUpdated(() => {
      void load();
    });
  }, [load]);

  return { donors, loading, error, reload: load };
}
