import { useCallback, useEffect, useRef, useState } from "react";
import {
  createEntryId,
  EMPTY_SCHOOL_INFORMATION,
  fetchAdminSchoolInformation,
  getSchoolInfoSectionLabel,
  saveSchoolInformation,
  SCHOOL_INFO_SECTIONS,
  validateRuleInput,
  validateTimingInput,
  validateUniformInput,
  type SchoolInfoCategoryKey,
  type SchoolInformationData,
  type SchoolInfoSectionKey,
  type SchoolRuleEntry,
  type SchoolTimingEntry,
  type SchoolUniformEntry,
} from "../../services/schoolInformationApi";
import { useSingleFlight } from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

interface SchoolInformationManagerProps {
  selectedSection?: SchoolInfoSectionKey;
  onSectionChange?: (section: SchoolInfoSectionKey) => void;
}

interface UniformDraft {
  classLabel: string;
  day: string;
  boys: string[];
  girls: string[];
}

type DeleteTarget =
  | { kind: "timing"; id: string; label: string }
  | { kind: "uniform"; id: string; label: string }
  | { kind: "rule"; id: string; label: string };

function emptyUniformDraft(): UniformDraft {
  return {
    classLabel: "",
    day: "",
    boys: [""],
    girls: [""],
  };
}

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function SchoolInformationManager({
  selectedSection: controlledSection,
  onSectionChange,
}: SchoolInformationManagerProps) {
  const [internalSection, setInternalSection] =
    useState<SchoolInfoSectionKey>(controlledSection ?? "nursery");
  const currentSection = controlledSection ?? internalSection;

  const [activeTab, setActiveTab] =
    useState<SchoolInfoCategoryKey>("timings");
  const [data, setData] = useState<SchoolInformationData>(
    EMPTY_SCHOOL_INFORMATION,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // Timings state
  const [newTimingClass, setNewTimingClass] = useState("");
  const [newTimingValue, setNewTimingValue] = useState("");
  const [editingTimingId, setEditingTimingId] = useState<string | null>(null);
  const [editTimingClass, setEditTimingClass] = useState("");
  const [editTimingValue, setEditTimingValue] = useState("");
  const [noteDraft, setNoteDraft] = useState("");

  // Uniform state
  const [showAddUniform, setShowAddUniform] = useState(false);
  const [newUniformDraft, setNewUniformDraft] = useState<UniformDraft>(
    emptyUniformDraft,
  );
  const [editingUniformId, setEditingUniformId] = useState<string | null>(null);
  const [editUniformDraft, setEditUniformDraft] = useState<UniformDraft>(
    emptyUniformDraft,
  );

  // Rules state
  const [newRuleText, setNewRuleText] = useState("");
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editRuleText, setEditRuleText] = useState("");

  const submitLock = useSingleFlight();
  const isSaving = submitLock.isLocked;
  const loadRequestSeqRef = useRef(0);

  const flashSuccess = useCallback((message: string) => {
    setSuccessMessage(message);
    window.setTimeout(() => {
      setSuccessMessage((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const resetForms = useCallback(() => {
    setDeleteTarget(null);
    setNewTimingClass("");
    setNewTimingValue("");
    setEditingTimingId(null);
    setEditTimingClass("");
    setEditTimingValue("");
    setShowAddUniform(false);
    setNewUniformDraft(emptyUniformDraft());
    setEditingUniformId(null);
    setEditUniformDraft(emptyUniformDraft());
    setNewRuleText("");
    setEditingRuleId(null);
    setEditRuleText("");
  }, []);

  const loadInformation = useCallback(
    async (section: SchoolInfoSectionKey) => {
      const seq = ++loadRequestSeqRef.current;
      try {
        setLoading(true);
        const loaded = await fetchAdminSchoolInformation(section);
        if (seq === loadRequestSeqRef.current) {
          setData(loaded);
          setNoteDraft(loaded.timingsNote);
          setError(null);
        }
      } catch (err) {
        if (seq === loadRequestSeqRef.current) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load school information.",
          );
        }
      } finally {
        if (seq === loadRequestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    resetForms();
    setError(null);
    setData(EMPTY_SCHOOL_INFORMATION);
    setNoteDraft("");
    void loadInformation(currentSection);
  }, [currentSection, loadInformation, resetForms]);

  const handleSelectSection = (nextSection: SchoolInfoSectionKey) => {
    if (nextSection === currentSection || submitLock.inFlightRef.current) {
      return;
    }
    setInternalSection(nextSection);
    onSectionChange?.(nextSection);
  };

  const persistData = async (
    nextData: SchoolInformationData,
    successText: string,
  ): Promise<boolean> => {
    let savedOk = false;
    await submitLock.runExclusive(async () => {
      try {
        setError(null);
        const saved = await saveSchoolInformation(currentSection, nextData);
        setData(saved);
        setNoteDraft(saved.timingsNote);
        flashSuccess(successText);
        savedOk = true;
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save school information.",
        );
      }
    });
    return savedOk;
  };

  // ── Timings Handlers ────────────────────────────────────────────────────────

  const handleAddTiming = async () => {
    let validated: { classLabel: string; timings: string };
    try {
      validated = validateTimingInput(newTimingClass, newTimingValue);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid timing entry.");
      return;
    }
    const nextEntry: SchoolTimingEntry = {
      id: createEntryId("timing"),
      ...validated,
    };
    const ok = await persistData(
      { ...data, timings: [...data.timings, nextEntry] },
      `Timing for "${validated.classLabel}" added and saved.`,
    );
    if (ok) {
      setNewTimingClass("");
      setNewTimingValue("");
    }
  };

  const startEditTiming = (entry: SchoolTimingEntry) => {
    setEditingTimingId(entry.id);
    setEditTimingClass(entry.classLabel);
    setEditTimingValue(entry.timings);
    setError(null);
  };

  const handleSaveEditTiming = async (id: string) => {
    let validated: { classLabel: string; timings: string };
    try {
      validated = validateTimingInput(editTimingClass, editTimingValue);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid timing entry.");
      return;
    }
    const nextTimings = data.timings.map((item) =>
      item.id === id ? { ...item, ...validated } : item,
    );
    const ok = await persistData(
      { ...data, timings: nextTimings },
      `Timing for "${validated.classLabel}" updated and saved.`,
    );
    if (ok) {
      setEditingTimingId(null);
    }
  };

  const handleMoveTiming = async (index: number, delta: -1 | 1) => {
    const nextTimings = moveItem(data.timings, index, delta);
    if (nextTimings === data.timings) return;
    await persistData(
      { ...data, timings: nextTimings },
      "Timings order updated and saved.",
    );
  };

  const handleSaveNote = async (noteText: string) => {
    const trimmed = noteText.trim();
    await persistData(
      { ...data, timingsNote: trimmed },
      trimmed ? "Schedule note saved." : "Schedule note cleared.",
    );
  };

  // ── Uniform Handlers ────────────────────────────────────────────────────────

  const handleAddUniform = async () => {
    let validated: ReturnType<typeof validateUniformInput>;
    try {
      validated = validateUniformInput(newUniformDraft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid uniform entry.");
      return;
    }
    const nextEntry: SchoolUniformEntry = {
      id: createEntryId("uniform"),
      ...validated,
    };
    const ok = await persistData(
      { ...data, uniforms: [...data.uniforms, nextEntry] },
      `Uniform entry for "${validated.classLabel} (${validated.day})" added and saved.`,
    );
    if (ok) {
      setNewUniformDraft(emptyUniformDraft());
      setShowAddUniform(false);
    }
  };

  const startEditUniform = (entry: SchoolUniformEntry) => {
    setEditingUniformId(entry.id);
    setEditUniformDraft({
      classLabel: entry.classLabel,
      day: entry.day,
      boys: entry.boys.length > 0 ? [...entry.boys] : [""],
      girls: entry.girls.length > 0 ? [...entry.girls] : [""],
    });
    setError(null);
  };

  const handleSaveEditUniform = async (id: string) => {
    let validated: ReturnType<typeof validateUniformInput>;
    try {
      validated = validateUniformInput(editUniformDraft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid uniform entry.");
      return;
    }
    const nextUniforms = data.uniforms.map((item) =>
      item.id === id ? { ...item, ...validated } : item,
    );
    const ok = await persistData(
      { ...data, uniforms: nextUniforms },
      `Uniform entry for "${validated.classLabel} (${validated.day})" updated and saved.`,
    );
    if (ok) {
      setEditingUniformId(null);
    }
  };

  const handleMoveUniform = async (index: number, delta: -1 | 1) => {
    const nextUniforms = moveItem(data.uniforms, index, delta);
    if (nextUniforms === data.uniforms) return;
    await persistData(
      { ...data, uniforms: nextUniforms },
      "Uniform schedule order updated and saved.",
    );
  };

  // ── Rules Handlers ──────────────────────────────────────────────────────────

  const handleAddRule = async () => {
    let cleanText: string;
    try {
      cleanText = validateRuleInput(newRuleText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rule text is required.");
      return;
    }
    const nextRule: SchoolRuleEntry = {
      id: createEntryId("rule"),
      text: cleanText,
    };
    const ok = await persistData(
      { ...data, rules: [...data.rules, nextRule] },
      "Rule added and saved.",
    );
    if (ok) {
      setNewRuleText("");
    }
  };

  const startEditRule = (rule: SchoolRuleEntry) => {
    setEditingRuleId(rule.id);
    setEditRuleText(rule.text);
    setError(null);
  };

  const handleSaveEditRule = async (id: string) => {
    let cleanText: string;
    try {
      cleanText = validateRuleInput(editRuleText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rule text is required.");
      return;
    }
    const nextRules = data.rules.map((item) =>
      item.id === id ? { ...item, text: cleanText } : item,
    );
    const ok = await persistData(
      { ...data, rules: nextRules },
      "Rule updated and saved.",
    );
    if (ok) {
      setEditingRuleId(null);
    }
  };

  const handleMoveRule = async (index: number, delta: -1 | 1) => {
    const nextRules = moveItem(data.rules, index, delta);
    if (nextRules === data.rules) return;
    await persistData(
      { ...data, rules: nextRules },
      "Rules order updated and saved.",
    );
  };

  // ── Confirm Delete ──────────────────────────────────────────────────────────

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    let nextData: SchoolInformationData;
    let msg: string;

    if (target.kind === "timing") {
      nextData = {
        ...data,
        timings: data.timings.filter((t) => t.id !== target.id),
      };
      msg = `Timing "${target.label}" deleted and saved.`;
    } else if (target.kind === "uniform") {
      nextData = {
        ...data,
        uniforms: data.uniforms.filter((u) => u.id !== target.id),
      };
      msg = `Uniform entry "${target.label}" deleted and saved.`;
    } else {
      nextData = {
        ...data,
        rules: data.rules.filter((r) => r.id !== target.id),
      };
      msg = "Rule deleted and saved.";
    }

    const ok = await persistData(nextData, msg);
    if (ok) {
      setDeleteTarget(null);
      if (target.kind === "timing" && editingTimingId === target.id) {
        setEditingTimingId(null);
      }
      if (target.kind === "uniform" && editingUniformId === target.id) {
        setEditingUniformId(null);
      }
      if (target.kind === "rule" && editingRuleId === target.id) {
        setEditingRuleId(null);
      }
    }
  };

  const currentSectionLabel = getSchoolInfoSectionLabel(currentSection);

  return (
    <div>
      <SectionHeader
        badge={currentSectionLabel.toUpperCase()}
        title="School Information"
        description={`Manage School Timings, School Uniform, and Rules & Regulations for ${currentSectionLabel}.`}
      />

      {/* School Section Selector */}
      <div
        role="tablist"
        aria-label="Select school section"
        className="mb-5 flex flex-wrap gap-2 rounded-xl border border-school-navy/10 bg-white p-1.5 shadow-xs"
      >
        {SCHOOL_INFO_SECTIONS.map((section) => {
          const isSelected = section.key === currentSection;
          return (
            <button
              key={section.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`admin-school-info-section-${section.key}`}
              onClick={() => handleSelectSection(section.key)}
              disabled={isSaving}
              className={`min-w-[160px] flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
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

      {/* Category Sub-Tabs */}
      <div
        role="tablist"
        aria-label="School information category"
        className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {(
          [
            {
              key: "timings",
              label: "School Timings",
              count: data.timings.length,
              icon: "clock",
            },
            {
              key: "uniform",
              label: "School Uniform",
              count: data.uniforms.length,
              icon: "shirt",
            },
            {
              key: "rules",
              label: "Rules & Regulations",
              count: data.rules.length,
              icon: "clipboard",
            },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`admin-school-info-tab-${tab.key}`}
              onClick={() => {
                setActiveTab(tab.key);
                setError(null);
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                isActive
                  ? "border-school-gold bg-school-gold/15 text-school-navy shadow-xs"
                  : "border-school-navy/10 bg-white text-school-muted hover:bg-school-cream hover:text-school-navy"
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon name={tab.icon} className="h-4 w-4 text-school-gold" />
                <span>{tab.label}</span>
              </span>
              <span className="rounded-full bg-school-navy/10 px-2 py-0.5 text-xs font-bold text-school-navy tabular-nums">
                {tab.count}
              </span>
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
          data-testid="admin-school-info-success"
          className="mb-6 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-700"
        >
          <Icon name="check" className="h-4 w-4 shrink-0 text-green-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading {currentSectionLabel} information...
        </div>
      ) : activeTab === "timings" ? (
        <div className="space-y-6">
          {/* Existing Timings */}
          <div className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Class-wise School Timings — {currentSectionLabel}
            </h3>
            <p className="mt-1 text-xs text-school-muted">
              Add, edit, reorder, or remove class timings. Changes save directly to the database.
            </p>

            {data.timings.length === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-school-navy/15 bg-school-cream/50 px-4 py-6 text-center text-sm text-school-muted">
                No timing entries yet. Add a class timing below.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {data.timings.map((entry, idx) => {
                  const isEditing = editingTimingId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      data-testid={`admin-timing-row-${idx}`}
                      className="rounded-xl border border-school-navy/10 bg-school-cream/45 p-4"
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveEditTiming(entry.id);
                          }}
                          className="space-y-3"
                        >
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-school-navy">
                                Class <span className="text-red-600">*</span>
                              </label>
                              <input
                                type="text"
                                value={editTimingClass}
                                onChange={(e) => setEditTimingClass(e.target.value)}
                                disabled={isSaving}
                                className="w-full rounded-lg border border-school-navy/15 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-school-navy">
                                Timings <span className="text-red-600">*</span>
                              </label>
                              <input
                                type="text"
                                value={editTimingValue}
                                onChange={(e) => setEditTimingValue(e.target.value)}
                                disabled={isSaving}
                                className="w-full rounded-lg border border-school-navy/15 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={isSaving}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
                            >
                              <Icon name="save" className="h-3.5 w-3.5" />
                              Save Timing
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTimingId(null)}
                              disabled={isSaving}
                              className="rounded-lg border border-school-navy/15 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-school-navy">
                              {entry.classLabel}
                            </p>
                            <p className="text-sm font-medium text-school-muted">
                              {entry.timings}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleMoveTiming(idx, -1)}
                              disabled={isSaving || idx === 0}
                              aria-label={`Move ${entry.classLabel} up`}
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleMoveTiming(idx, 1)}
                              disabled={
                                isSaving || idx === data.timings.length - 1
                              }
                              aria-label={`Move ${entry.classLabel} down`}
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditTiming(entry)}
                              disabled={isSaving}
                              className="inline-flex items-center gap-1 rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream"
                            >
                              <Icon name="pencil" className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "timing",
                                  id: entry.id,
                                  label: `${entry.classLabel} (${entry.timings})`,
                                })
                              }
                              disabled={isSaving}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <Icon name="trash" className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add New Timing */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddTiming();
            }}
            noValidate
            className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm"
          >
            <h4 className="font-serif text-lg font-bold text-school-navy">
              Add New Timing Entry
            </h4>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-timing-class"
                  className="mb-1.5 block text-sm font-semibold text-school-navy"
                >
                  Class <span className="text-red-600">*</span>
                </label>
                <input
                  id="new-timing-class"
                  type="text"
                  value={newTimingClass}
                  onChange={(e) => setNewTimingClass(e.target.value)}
                  disabled={isSaving}
                  placeholder="e.g. LKG & UKG or 6–9 & 11"
                  className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-timing-value"
                  className="mb-1.5 block text-sm font-semibold text-school-navy"
                >
                  Timings <span className="text-red-600">*</span>
                </label>
                <input
                  id="new-timing-value"
                  type="text"
                  value={newTimingValue}
                  onChange={(e) => setNewTimingValue(e.target.value)}
                  disabled={isSaving}
                  placeholder="e.g. 8:45 AM – 2:00 PM"
                  className="w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-4">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-5 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="plus" className="h-4 w-4" />
                Add Timing
              </button>
            </div>
          </form>

          {/* Optional Note Below Timings Table */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveNote(noteDraft);
            }}
            className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm"
          >
            <label
              htmlFor="timings-note-input"
              className="block font-serif text-lg font-bold text-school-navy"
            >
              Note Below Timings Table (Optional)
            </label>
            <p className="mt-1 text-xs text-school-muted">
              Displayed right below the timings table on the public page when provided.
            </p>
            <textarea
              id="timings-note-input"
              rows={2}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              disabled={isSaving}
              placeholder="e.g. 10 & 12 will have classes on all Saturdays except 2nd Saturday."
              className="mt-3 w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-school-navy px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-school-navy-light disabled:opacity-50"
              >
                <Icon name="save" className="h-4 w-4" />
                Save Note
              </button>
              {(noteDraft || data.timingsNote) && (
                <button
                  type="button"
                  onClick={() => void handleSaveNote("")}
                  disabled={isSaving}
                  className="rounded-lg border border-school-navy/15 px-4 py-2 text-sm font-semibold text-school-muted hover:bg-school-cream hover:text-school-navy disabled:opacity-50"
                >
                  Clear Note
                </button>
              )}
            </div>
          </form>
        </div>
      ) : activeTab === "uniform" ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-school-navy">
                  School Uniform Entries — {currentSectionLabel}
                </h3>
                <p className="mt-1 text-xs text-school-muted">
                  Manage Class, Day, Boys&apos; Uniform, and Girls&apos; Uniform entries separately.
                </p>
              </div>
              {!showAddUniform && (
                <button
                  type="button"
                  data-testid="admin-open-add-uniform"
                  onClick={() => {
                    setShowAddUniform(true);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2 text-sm font-semibold text-school-navy hover:bg-school-gold-hover"
                >
                  <Icon name="plus" className="h-4 w-4" />
                  Add Uniform Entry
                </button>
              )}
            </div>

            {showAddUniform && (
              <div className="mt-5 rounded-xl border border-school-gold/40 bg-school-cream/60 p-5">
                <h4 className="font-serif text-lg font-bold text-school-navy">
                  New Uniform Entry
                </h4>
                <UniformEntryForm
                  draft={newUniformDraft}
                  onChange={setNewUniformDraft}
                  onSubmit={() => void handleAddUniform()}
                  onCancel={() => {
                    setShowAddUniform(false);
                    setNewUniformDraft(emptyUniformDraft());
                  }}
                  submitLabel="Save Uniform Entry"
                  disabled={isSaving}
                  idPrefix="add-uniform"
                />
              </div>
            )}

            {data.uniforms.length === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-school-navy/15 bg-school-cream/50 px-4 py-6 text-center text-sm text-school-muted">
                No uniform entries yet. Click &quot;Add Uniform Entry&quot; to add one.
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                {data.uniforms.map((entry, idx) => {
                  const isEditing = editingUniformId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      data-testid={`admin-uniform-row-${idx}`}
                      className="rounded-xl border border-school-navy/10 bg-school-cream/40 p-4 sm:p-5"
                    >
                      {isEditing ? (
                        <div>
                          <h4 className="mb-3 font-serif text-base font-bold text-school-navy">
                            Edit Uniform Entry
                          </h4>
                          <UniformEntryForm
                            draft={editUniformDraft}
                            onChange={setEditUniformDraft}
                            onSubmit={() =>
                              void handleSaveEditUniform(entry.id)
                            }
                            onCancel={() => setEditingUniformId(null)}
                            submitLabel="Save Changes"
                            disabled={isSaving}
                            idPrefix={`edit-uniform-${entry.id}`}
                          />
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-school-navy/10 pb-3">
                            <div>
                              <span className="inline-block rounded-md bg-school-navy px-2.5 py-1 text-xs font-bold text-school-gold-light">
                                {entry.classLabel}
                              </span>
                              <span className="ml-2.5 text-sm font-semibold text-school-navy">
                                {entry.day}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleMoveUniform(idx, -1)}
                                disabled={isSaving || idx === 0}
                                aria-label={`Move ${entry.classLabel} ${entry.day} up`}
                                className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleMoveUniform(idx, 1)}
                                disabled={
                                  isSaving || idx === data.uniforms.length - 1
                                }
                                aria-label={`Move ${entry.classLabel} ${entry.day} down`}
                                className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditUniform(entry)}
                                disabled={isSaving}
                                className="inline-flex items-center gap-1 rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream"
                              >
                                <Icon name="pencil" className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "uniform",
                                    id: entry.id,
                                    label: `${entry.classLabel} — ${entry.day}`,
                                  })
                                }
                                disabled={isSaving}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                              >
                                <Icon name="trash" className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="rounded-lg border border-school-navy/8 bg-white p-3.5">
                              <p className="text-xs font-bold uppercase tracking-wider text-school-gold">
                                Boys
                              </p>
                              <ul className="mt-2 space-y-1 text-sm text-school-navy">
                                {entry.boys.map((item, i) => (
                                  <li
                                    key={`${entry.id}-b-${i}`}
                                    className="flex items-start gap-2"
                                  >
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-school-gold" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div className="rounded-lg border border-school-navy/8 bg-white p-3.5">
                              <p className="text-xs font-bold uppercase tracking-wider text-school-gold">
                                Girls
                              </p>
                              <ul className="mt-2 space-y-1 text-sm text-school-navy">
                                {entry.girls.map((item, i) => (
                                  <li
                                    key={`${entry.id}-g-${i}`}
                                    className="flex items-start gap-2"
                                  >
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-school-gold" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Existing Rules */}
          <div className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Rules &amp; Regulations — {currentSectionLabel}
            </h3>
            <p className="mt-1 text-xs text-school-muted">
              Add, edit, reorder, or delete rules for {currentSectionLabel}.
            </p>

            {data.rules.length === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-school-navy/15 bg-school-cream/50 px-4 py-6 text-center text-sm text-school-muted">
                No rules configured for {currentSectionLabel} yet. Add a rule below if applicable.
              </p>
            ) : (
              <ol className="mt-5 space-y-3">
                {data.rules.map((rule, idx) => {
                  const isEditing = editingRuleId === rule.id;
                  return (
                    <li
                      key={rule.id}
                      data-testid={`admin-rule-row-${idx}`}
                      className="rounded-xl border border-school-navy/10 bg-school-cream/45 p-4"
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveEditRule(rule.id);
                          }}
                          className="space-y-3"
                        >
                          <label className="block text-xs font-semibold text-school-navy">
                            Rule {idx + 1} <span className="text-red-600">*</span>
                          </label>
                          <textarea
                            rows={3}
                            value={editRuleText}
                            onChange={(e) => setEditRuleText(e.target.value)}
                            disabled={isSaving}
                            className="w-full rounded-lg border border-school-navy/15 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={isSaving}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
                            >
                              <Icon name="save" className="h-3.5 w-3.5" />
                              Save Rule
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRuleId(null)}
                              disabled={isSaving}
                              className="rounded-lg border border-school-navy/15 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-school-navy text-xs font-bold text-school-gold-light tabular-nums">
                              {idx + 1}
                            </span>
                            <p className="min-w-0 flex-1 text-sm leading-relaxed text-school-navy [overflow-wrap:anywhere]">
                              {rule.text}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleMoveRule(idx, -1)}
                              disabled={isSaving || idx === 0}
                              aria-label={`Move rule ${idx + 1} up`}
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleMoveRule(idx, 1)}
                              disabled={
                                isSaving || idx === data.rules.length - 1
                              }
                              aria-label={`Move rule ${idx + 1} down`}
                              className="rounded-lg border border-school-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream disabled:opacity-40"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditRule(rule)}
                              disabled={isSaving}
                              className="inline-flex items-center gap-1 rounded-lg border border-school-navy/15 bg-white px-3 py-1.5 text-xs font-semibold text-school-navy hover:bg-school-cream"
                            >
                              <Icon name="pencil" className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "rule",
                                  id: rule.id,
                                  label: `Rule ${idx + 1}`,
                                })
                              }
                              disabled={isSaving}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            >
                              <Icon name="trash" className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {/* Add New Rule */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddRule();
            }}
            noValidate
            className="rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm"
          >
            <label
              htmlFor="new-rule-text"
              className="block font-serif text-lg font-bold text-school-navy"
            >
              Add New Rule
            </label>
            <textarea
              id="new-rule-text"
              rows={3}
              value={newRuleText}
              onChange={(e) => setNewRuleText(e.target.value)}
              disabled={isSaving}
              placeholder="Enter rule or regulation text..."
              className="mt-3 w-full rounded-lg border border-school-navy/15 px-3.5 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
            />
            <div className="mt-3">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-5 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
              >
                <Icon name="plus" className="h-4 w-4" />
                Add Rule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-school-info-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="delete-school-info-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Confirm Deletion
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Remove{" "}
              <strong className="text-school-navy">{deleteTarget.label}</strong>{" "}
              from{" "}
              <strong className="text-school-navy">{currentSectionLabel}</strong>?
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isSaving}
                className="rounded-lg border border-school-navy/15 px-4 py-2 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="admin-confirm-delete-school-info"
                onClick={() => void handleConfirmDelete()}
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function UniformEntryForm({
  draft,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  disabled,
  idPrefix,
}: {
  draft: UniformDraft;
  onChange: (next: UniformDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  submitLabel: string;
  disabled: boolean;
  idPrefix: string;
}) {
  const updateListItem = (
    field: "boys" | "girls",
    idx: number,
    value: string,
  ) => {
    const next = [...draft[field]];
    next[idx] = value;
    onChange({ ...draft, [field]: next });
  };

  const addListItem = (field: "boys" | "girls") => {
    onChange({ ...draft, [field]: [...draft[field], ""] });
  };

  const removeListItem = (field: "boys" | "girls", idx: number) => {
    if (draft[field].length <= 1) return;
    onChange({
      ...draft,
      [field]: draft[field].filter((_, i) => i !== idx),
    });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
      className="mt-3 space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-class`}
            className="mb-1 block text-xs font-semibold text-school-navy"
          >
            Class <span className="text-red-600">*</span>
          </label>
          <input
            id={`${idPrefix}-class`}
            type="text"
            value={draft.classLabel}
            onChange={(e) =>
              onChange({ ...draft, classLabel: e.target.value })
            }
            disabled={disabled}
            placeholder="e.g. VI Std and VII Std"
            className="w-full rounded-lg border border-school-navy/15 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-day`}
            className="mb-1 block text-xs font-semibold text-school-navy"
          >
            Day <span className="text-red-600">*</span>
          </label>
          <input
            id={`${idPrefix}-day`}
            type="text"
            value={draft.day}
            onChange={(e) => onChange({ ...draft, day: e.target.value })}
            disabled={disabled}
            placeholder="e.g. Monday or Tuesday, Thursday, Friday"
            className="w-full rounded-lg border border-school-navy/15 bg-white px-3 py-2 text-sm text-school-navy focus:border-school-gold focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {(["boys", "girls"] as const).map((gender) => {
          const label =
            gender === "boys" ? "Boys' Uniform Items" : "Girls' Uniform Items";
          return (
            <div
              key={gender}
              className="rounded-lg border border-school-navy/10 bg-white p-3.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-school-navy">
                  {label} <span className="text-red-600">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => addListItem(gender)}
                  disabled={disabled}
                  className="inline-flex items-center gap-1 rounded-md border border-school-navy/15 bg-school-cream px-2 py-1 text-xs font-semibold text-school-navy hover:bg-school-cream-alt"
                >
                  <Icon name="plus" className="h-3 w-3" />
                  Add Item
                </button>
              </div>
              <div className="space-y-2">
                {draft[gender].map((itemVal, idx) => (
                  <div key={`${gender}-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`${label} ${idx + 1}`}
                      value={itemVal}
                      onChange={(e) =>
                        updateListItem(gender, idx, e.target.value)
                      }
                      disabled={disabled}
                      placeholder="Enter uniform item"
                      className="min-w-0 flex-1 rounded-lg border border-school-navy/15 px-3 py-1.5 text-sm text-school-navy focus:border-school-gold focus:outline-none"
                    />
                    {draft[gender].length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeListItem(gender, idx)}
                        disabled={disabled}
                        aria-label={`Remove ${gender} item ${idx + 1}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Icon name="x" className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={disabled}
          className="inline-flex items-center gap-1.5 rounded-lg bg-school-gold px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-gold-hover disabled:opacity-50"
        >
          <Icon name="save" className="h-3.5 w-3.5" />
          {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className="rounded-lg border border-school-navy/15 bg-white px-4 py-2 text-xs font-semibold text-school-navy hover:bg-school-cream"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
