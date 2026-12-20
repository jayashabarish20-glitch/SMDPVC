import { useCallback, useEffect, useState } from "react";
import {
  createSchoolMember,
  deleteSchoolMember,
  fetchAdminSchoolMembers,
  reorderSchoolMembers,
  updateSchoolMember,
  type SchoolMember,
} from "../../services/schoolMembersApi";
import { createIdempotencyKey, useSingleFlight } from "../../utils/submissionGuard";
import { Icon } from "../Icon";
import { SectionHeader } from "./SectionHeader";

export function MembersManager() {
  const [members, setMembers] = useState<SchoolMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberDetails, setMemberDetails] = useState("");
  const [saveKey, setSaveKey] = useState<string>(() => createIdempotencyKey());
  const [deleteTarget, setDeleteTarget] = useState<SchoolMember | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const submitLock = useSingleFlight();
  const actionLock = useSingleFlight();
  const isSaving = submitLock.isLocked;
  const isActionBusy = actionLock.isLocked;

  const flashSuccess = useCallback((message: string) => {
    setSuccessMessage(message);
    window.setTimeout(() => {
      setSuccessMessage((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const loadMembers = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchAdminSchoolMembers();
      setMembers(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Members.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleOpenCreate = () => {
    if (submitLock.inFlightRef.current) return;
    setEditingMemberId(null);
    setMemberDetails("");
    setSaveKey(createIdempotencyKey());
    setIsFormOpen(true);
    setError(null);
  };

  const handleOpenEdit = (member: SchoolMember) => {
    if (submitLock.inFlightRef.current) return;
    setEditingMemberId(member.id);
    setMemberDetails(member.memberDetails);
    setSaveKey(createIdempotencyKey());
    setIsFormOpen(true);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCancelForm = () => {
    if (submitLock.inFlightRef.current) return;
    setIsFormOpen(false);
    setEditingMemberId(null);
    setMemberDetails("");
    setError(null);
  };

  const handleSave = async () => {
    await submitLock.runExclusive(async () => {
      const cleanedDetails = memberDetails.trim();
      if (!cleanedDetails) {
        setError("Member Details is required.");
        return;
      }

      try {
        setError(null);
        const wasEditing = Boolean(editingMemberId);
        if (editingMemberId) {
          await updateSchoolMember(editingMemberId, {
            memberDetails: cleanedDetails,
            idempotencyKey: saveKey,
          });
        } else {
          await createSchoolMember({
            memberDetails: cleanedDetails,
            displayOrder: members.length,
            isActive: true,
            idempotencyKey: saveKey,
          });
        }

        setIsFormOpen(false);
        setEditingMemberId(null);
        setMemberDetails("");
        await loadMembers();
        flashSuccess(
          wasEditing
            ? `Member "${cleanedDetails}" updated successfully.`
            : `Member "${cleanedDetails}" added successfully.`,
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save member.",
        );
      }
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await actionLock.runExclusive(async () => {
      try {
        setError(null);
        await deleteSchoolMember(target.id);
        setDeleteTarget(null);
        if (editingMemberId === target.id) {
          setIsFormOpen(false);
          setEditingMemberId(null);
          setMemberDetails("");
        }
        await loadMembers();
        flashSuccess(`Member "${target.memberDetails}" deleted successfully.`);
      } catch (err) {
        setDeleteTarget(null);
        setError(
          err instanceof Error ? err.message : "Failed to delete member.",
        );
      }
    });
  };

  const persistReorder = async (reordered: SchoolMember[]) => {
    await actionLock.runExclusive(async () => {
      const previous = members;
      setMembers(reordered);
      try {
        setError(null);
        const updated = await reorderSchoolMembers(reordered.map((m) => m.id));
        setMembers(updated);
        flashSuccess("Members display order updated.");
      } catch (err) {
        setMembers(previous);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to save display order.",
        );
      }
    });
  };

  const handleMoveOrder = (index: number, direction: "up" | "down") => {
    if (actionLock.inFlightRef.current || isSaving) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= members.length) return;

    const reordered = [...members];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    void persistReorder(reordered);
  };

  const handleDropOnMember = (targetId: string) => {
    if (
      !draggedId ||
      draggedId === targetId ||
      actionLock.inFlightRef.current ||
      isSaving
    ) {
      setDraggedId(null);
      return;
    }

    const fromIndex = members.findIndex((m) => m.id === draggedId);
    const toIndex = members.findIndex((m) => m.id === targetId);
    setDraggedId(null);
    if (fromIndex === -1 || toIndex === -1) return;

    const reordered = [...members];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    void persistReorder(reordered);
  };

  return (
    <div>
      <SectionHeader
        badge="HOME PAGE"
        title="Members"
        description="Manage the Members displayed below Society Members on the public Home Page."
      />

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

      {!isFormOpen ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleOpenCreate}
            disabled={isSaving || isActionBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
          >
            <Icon name="plus" className="h-4 w-4" />
            Add Member
          </button>
          {members.length > 0 && (
            <span className="text-xs font-medium text-school-muted">
              {members.length} {members.length === 1 ? "member" : "members"} saved
            </span>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          noValidate
          className="mb-8 space-y-5 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex items-center justify-between border-b border-school-navy/10 pb-3">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              {editingMemberId ? "Edit Member" : "Add Member"}
            </h3>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving}
              className="text-sm font-medium text-school-muted hover:text-school-navy disabled:opacity-50"
            >
              Cancel
            </button>
          </div>

          <div>
            <label
              htmlFor="member-details-input"
              className="mb-1.5 block text-sm font-semibold text-school-navy"
            >
              Member Details <span className="text-red-600">*</span>
            </label>
            <input
              id="member-details-input"
              type="text"
              required
              value={memberDetails}
              onChange={(e) => {
                setSaveKey(createIdempotencyKey());
                setMemberDetails(e.target.value);
              }}
              placeholder="e.g., Dr. Rajesh Kumar — M.Sc., B.Ed."
              disabled={isSaving}
              className="w-full rounded-lg border border-school-navy/20 bg-school-cream/40 px-4 py-2.5 text-sm text-school-navy focus:border-school-gold focus:outline-none disabled:opacity-50"
            />
            <p className="mt-1.5 text-xs text-school-muted">
              Enter the member&apos;s name and degree / qualification together in this field.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-school-gold px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold-hover disabled:opacity-50"
            >
              {isSaving && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-school-navy/30 border-t-school-navy" />
              )}
              {isSaving
                ? "Saving..."
                : editingMemberId
                  ? "Save Changes"
                  : "Save Member"}
            </button>
            <button
              type="button"
              onClick={handleCancelForm}
              disabled={isSaving}
              className="flex-1 rounded-lg border border-school-navy/15 px-4 py-2.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-cream disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && members.length === 0 ? (
        <div className="rounded-2xl border border-school-navy/10 bg-white p-10 text-center text-sm text-school-muted">
          Loading Members...
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-school-navy/20 bg-white p-10 text-center text-school-muted">
          <Icon
            name="user"
            className="mx-auto mb-3 h-10 w-10 text-school-gold/40"
          />
          <p className="text-base font-medium text-school-navy">
            No members added yet.
          </p>
          <p className="mt-1 text-sm text-school-muted">
            Click &ldquo;Add Member&rdquo; above to add a member&apos;s name and qualification.
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-school-navy/10 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-school-navy/10 pb-3">
            <h3 className="font-serif text-xl font-bold text-school-navy">
              Saved Members ({members.length})
            </h3>
            <span className="text-xs text-school-muted">
              Drag rows or use arrows to reorder
            </span>
          </div>

          <div className="divide-y divide-school-navy/10">
            {members.map((member, index) => (
              <div
                key={member.id}
                draggable={!isSaving && !isActionBusy}
                onDragStart={() => setDraggedId(member.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropOnMember(member.id)}
                onDragEnd={() => setDraggedId(null)}
                className={`flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center ${
                  draggedId === member.id ? "opacity-50" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words font-serif text-base font-bold text-school-navy sm:text-lg [overflow-wrap:anywhere]">
                    {member.memberDetails}
                  </p>
                  <p className="mt-1 text-xs font-medium text-school-muted/80">
                    Display Order: {member.displayOrder}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <div className="flex items-center gap-1 rounded-lg border border-school-navy/10 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "up")}
                      disabled={index === 0 || isActionBusy || isSaving}
                      aria-label={`Move ${member.memberDetails} up`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(index, "down")}
                      disabled={
                        index === members.length - 1 || isActionBusy || isSaving
                      }
                      aria-label={`Move ${member.memberDetails} down`}
                      className="rounded p-1.5 text-school-navy hover:bg-school-cream disabled:opacity-30"
                    >
                      <Icon name="up" className="h-4 w-4 rotate-180" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(member)}
                    disabled={isActionBusy || isSaving}
                    className="rounded-lg bg-school-cream px-3 py-1.5 text-sm font-semibold text-school-navy transition-colors hover:bg-school-gold/20 disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(member)}
                    disabled={isActionBusy || isSaving}
                    className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-school-navy/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-school-navy/10 bg-white p-6 shadow-2xl">
            <h3
              id="delete-member-dialog-title"
              className="font-serif text-xl font-bold text-school-navy"
            >
              Delete Member?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-school-muted">
              Are you sure you want to delete{" "}
              <strong className="text-school-navy">
                {deleteTarget.memberDetails}
              </strong>
              ? This entry will be removed from the public Home Page.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isActionBusy}
                className="rounded-lg border border-school-navy/15 px-4 py-2 text-sm font-semibold text-school-navy hover:bg-school-cream disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={isActionBusy}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isActionBusy && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                )}
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
