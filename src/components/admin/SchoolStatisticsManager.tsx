import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteSchoolStatistics,
  fetchAdminSchoolStatistics,
  getSchoolStatSectionLabel,
  parseWholeNumberInput,
  SCHOOL_STAT_SECTIONS,
  upsertSchoolStatistics,
  type SchoolStatistics,
  type SchoolStatSection,
} from "../../services/schoolStatisticsApi";
import { useSingleFlight } from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface SchoolStatisticsManagerProps {
  selectedSection?: SchoolStatSection;
  onSectionChange?: (section: SchoolStatSection) => void;
}

export function SchoolStatisticsManager({
  selectedSection: controlledSection,
  onSectionChange,
}: SchoolStatisticsManagerProps) {
  const [internalSection, setInternalSection] =
    useState<SchoolStatSection>(controlledSection ?? "nursery");
  const currentSection = controlledSection ?? internalSection;

  const [savedStats, setSavedStats] = useState<SchoolStatistics | null>(null);
  const [totalStudents, setTotalStudents] = useState("");
  const [totalTeachers, setTotalTeachers] = useState("");
  const [totalClasses, setTotalClasses] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const submitLock = useSingleFlight();
  const isSaving = submitLock.isLocked;
  const loadRequestSeqRef = useRef(0);

  const flashSuccess = useCallback((message: string) => {
    setSuccessMessage(message);
    window.setTimeout(() => {
      setSuccessMessage((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const loadStatistics = useCallback(async (section: SchoolStatSection) => {
    const seq = ++loadRequestSeqRef.current;
    try {
      setLoading(true);
      const data = await fetchAdminSchoolStatistics(section);
      if (seq === loadRequestSeqRef.current) {
        setSavedStats(data);
        setTotalStudents(data ? String(data.totalStudents) : "");
        setTotalTeachers(data ? String(data.totalTeachers) : "");
        setTotalClasses(data ? String(data.totalClasses) : "");
        setError(null);
      }
    } catch (err) {
      if (seq === loadRequestSeqRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load school statistics.",
        );
      }
    } finally {
      if (seq === loadRequestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setConfirmClearOpen(false);
    setError(null);
    setSavedStats(null);
    setTotalStudents("");
    setTotalTeachers("");
    setTotalClasses("");
    void loadStatistics(currentSection);
  }, [currentSection, loadStatistics]);

  const handleSelectSectionTab = (nextSection: SchoolStatSection) => {
    if (nextSection === currentSection || submitLock.inFlightRef.current) {
      return;
    }
    setInternalSection(nextSection);
    onSectionChange?.(nextSection);
  };

  const handleSave = async () => {
    await submitLock.runExclusive(async () => {
      let parsedStudents: number;
      let parsedTeachers: number;
      let parsedClasses: number;

      try {
        parsedStudents = parseWholeNumberInput(totalStudents, "Total Students");
        parsedTeachers = parseWholeNumberInput(totalTeachers, "Total Teachers");
        parsedClasses = parseWholeNumberInput(totalClasses, "Total Classes");
      } catch (validationErr) {
        setError(
          validationErr instanceof Error
            ? validationErr.message
            : "Please enter valid non-negative whole numbers.",
        );
        return;
      }

      try {
        setError(null);
        const saved = await upsertSchoolStatistics(currentSection, {
          totalStudents: parsedStudents,
          totalTeachers: parsedTeachers,
          totalClasses: parsedClasses,
        });
        setSavedStats(saved);
        setTotalStudents(String(saved.totalStudents));
        setTotalTeachers(String(saved.totalTeachers));
        setTotalClasses(String(saved.totalClasses));
        flashSuccess(
          `School statistics for ${getSchoolStatSectionLabel(currentSection)} saved successfully.`,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save school statistics.",
        );
      }
    });
  };

  const handleConfirmClear = async () => {
    await submitLock.runExclusive(async () => {
      try {
        setError(null);
        await deleteSchoolStatistics(currentSection);
        setConfirmClearOpen(false);
        setSavedStats(null);
        setTotalStudents("");
        setTotalTeachers("");
        setTotalClasses("");
        flashSuccess(
          `School statistics for ${getSchoolStatSectionLabel(currentSection)} cleared.`,
        );
      } catch (err) {
        setConfirmClearOpen(false);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to clear school statistics.",
        );
      }
    });
  };

  const currentSectionLabel = getSchoolStatSectionLabel(currentSection);

  return (
    <div>
      <SectionHeader
        badge={currentSectionLabel.toUpperCase()}
        title="School Statistics"
        description={`Manage Total Students, Total Teachers, and Total Classes counts for ${currentSectionLabel}.`}
      />

      {/* School Section Selector */}
      <div
        role="tablist"
        aria-label="School section for statistics"
        className="mb-6 flex flex-wrap gap-2 rounded-xl border border-school-navy/10 bg-white p-1.5 shadow-xs"
      >
        {SCHOOL_STAT_SECTIONS.map((section) => {
          const isSelected = section.key === currentSection;
          return (
            <button
              key={section.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelectSectionTab(section.key)}
              disabled={isSaving}
              className={`flex-1 min-w-[140px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
                isSelected
                  ? "bg-school-navy text-white shadow-xs"
                  : "text-school-muted hover:bg-school-cream hover:text-school-navy"
              }`}
            >
              {section.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold underline hover:text-red-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-700"
        >
          ✓ {successMessage}
        </div>
      )}

      {loading && !savedStats && totalStudents === "" ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading {currentSectionLabel} statistics...
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
            noValidate
            className="space-y-6 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-school-navy/10 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-school-navy">
                  {currentSectionLabel} Counts
                </h3>
                <p className="mt-0.5 text-xs text-school-muted">
                  Enter non-negative whole numbers (0 or greater).
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  savedStats
                    ? "bg-green-100 text-green-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {savedStats ? "Configured" : "Not configured yet"}
              </span>
            </div>

            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="stats-students-input"
                  className="mb-1.5 block text-sm font-semibold text-school-navy"
                >
                  Total Students <span className="text-red-600">*</span>
                </label>
                <input
                  id="stats-students-input"
                  type="text"
                  inputMode="numeric"
                  required
                  value={totalStudents}
                  disabled={isSaving || loading}
                  onChange={(e) => setTotalStudents(e.target.value)}
                  placeholder="Enter whole number"
                  className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                />
              </div>

              <div>
                <label
                  htmlFor="stats-teachers-input"
                  className="mb-1.5 block text-sm font-semibold text-school-navy"
                >
                  Total Teachers <span className="text-red-600">*</span>
                </label>
                <input
                  id="stats-teachers-input"
                  type="text"
                  inputMode="numeric"
                  required
                  value={totalTeachers}
                  disabled={isSaving || loading}
                  onChange={(e) => setTotalTeachers(e.target.value)}
                  placeholder="Enter whole number"
                  className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                />
              </div>

              <div>
                <label
                  htmlFor="stats-classes-input"
                  className="mb-1.5 block text-sm font-semibold text-school-navy"
                >
                  Total Classes <span className="text-red-600">*</span>
                </label>
                <input
                  id="stats-classes-input"
                  type="text"
                  inputMode="numeric"
                  required
                  value={totalClasses}
                  disabled={isSaving || loading}
                  onChange={(e) => setTotalClasses(e.target.value)}
                  placeholder="Enter whole number"
                  className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row">
              <button
                type="submit"
                disabled={isSaving || loading}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                {isSaving && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
                )}
                {isSaving ? "Saving..." : "Save Statistics"}
              </button>
              {savedStats && (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  disabled={isSaving || loading}
                  className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                  Clear Saved Statistics
                </button>
              )}
            </div>
          </form>

          {savedStats && (
            <div className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
              <p className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-school-gold">
                Saved Public Preview — {currentSectionLabel}
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  {
                    label: "TOTAL STUDENTS",
                    value: savedStats.totalStudents,
                    icon: "graduation" as const,
                  },
                  {
                    label: "TOTAL TEACHERS",
                    value: savedStats.totalTeachers,
                    icon: "user" as const,
                  },
                  {
                    label: "TOTAL CLASSES",
                    value: savedStats.totalClasses,
                    icon: "book" as const,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    data-testid="admin-stat-preview-card"
                    className="flex flex-col items-center rounded-xl border border-school-navy/10 bg-school-cream/75 px-4 py-5 text-center"
                  >
                    <Icon
                      name={item.icon}
                      className="h-5 w-5 text-school-gold"
                    />
                    <p className="mt-2.5 font-serif text-2xl font-bold text-school-navy tabular-nums">
                      {item.value}
                    </p>
                    <p className="mt-1 text-xs font-bold uppercase tracking-[0.14em] text-school-muted">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-stats-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="clear-stats-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Clear {currentSectionLabel} Statistics?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              This will remove the saved student, teacher, and class counts for{" "}
              <strong className="text-school-navy">
                {currentSectionLabel}
              </strong>
              . The public page will show an empty unconfigured state until
              counts are saved again.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                disabled={isSaving}
                className="rounded-lg border border-school-navy/15 px-4 py-2 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmClear()}
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
