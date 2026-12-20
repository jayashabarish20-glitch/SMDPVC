import { useTeachers } from "../hooks/useTeachers";
import {
  getTeacherSectionLabel,
  type Teacher,
  type TeacherSchoolSection,
} from "../services/teachersApi";
import { Icon } from "./Icon";
import { MediaImage } from "./MediaImage";

interface TeachersDirectorySectionProps {
  schoolSection: TeacherSchoolSection;
}

function TeacherCard({ teacher }: { teacher: Teacher }) {
  return (
    <article
      data-testid="teacher-card"
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-school-navy/10 bg-white shadow-[0_6px_18px_rgba(11,23,54,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-school-gold/40 hover:shadow-[0_12px_28px_rgba(11,23,54,0.1)] sm:rounded-2xl"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden border-b border-school-navy/8 bg-school-cream-alt">
        <MediaImage
          src={teacher.imageUrl}
          alt={teacher.imageAlt || teacher.teacherName}
          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
          fallback={
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-school-cream-alt to-school-cream text-school-muted">
              <Icon
                name="user"
                className="h-10 w-10 text-school-navy/25 sm:h-12 sm:w-12"
              />
            </div>
          }
        />
      </div>

      <div className="flex flex-1 flex-col justify-start p-3 text-center sm:p-3.5">
        <h3 className="font-serif text-sm font-bold leading-snug text-school-navy break-words [overflow-wrap:anywhere] sm:text-[15px]">
          {teacher.teacherName}
        </h3>
        <p className="mt-1 text-xs font-semibold leading-snug text-school-gold-hover break-words [overflow-wrap:anywhere] sm:text-[13px]">
          {teacher.qualification}
        </p>
      </div>
    </article>
  );
}

export function TeachersDirectorySection({
  schoolSection,
}: TeachersDirectorySectionProps) {
  const { teachers, loading, error, reload } = useTeachers(schoolSection);
  const sectionLabel = getTeacherSectionLabel(schoolSection);

  if (loading && teachers.length === 0) {
    return (
      <div
        className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 lg:gap-5"
        aria-busy="true"
        aria-label={`Loading ${sectionLabel} teachers`}
      >
        {[0, 1, 2, 3, 4].map((index) => (
          <div
            key={index}
            className="animate-pulse overflow-hidden rounded-xl border border-school-navy/8 bg-white sm:rounded-2xl"
          >
            <div className="aspect-[4/5] w-full bg-school-cream-alt" />
            <div className="space-y-2 p-3 sm:p-3.5">
              <div className="mx-auto h-4 w-3/4 rounded bg-school-navy/10" />
              <div className="mx-auto h-3 w-1/2 rounded bg-school-navy/8" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error && teachers.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-school-navy/10 bg-white/80 px-6 py-10 text-center">
        <p
          role="status"
          className="text-sm font-medium text-school-muted sm:text-base"
        >
          Teacher directory records are temporarily unavailable.
        </p>
        <button
          type="button"
          onClick={() => void reload()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-navy px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-school-navy-light"
        >
          Retry
        </button>
      </div>
    );
  }

  if (teachers.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-dashed border-school-navy/15 bg-white/70 px-6 py-10 text-center">
        <Icon name="user" className="mx-auto h-9 w-9 text-school-gold/60" />
        <p className="mt-3 text-sm font-medium text-school-muted sm:text-base">
          No teacher records have been added for {sectionLabel} yet.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="teachers-grid"
      data-school-section={schoolSection}
      className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 lg:gap-5"
    >
      {teachers.map((teacher) => (
        <TeacherCard key={teacher.id} teacher={teacher} />
      ))}
    </div>
  );
}
