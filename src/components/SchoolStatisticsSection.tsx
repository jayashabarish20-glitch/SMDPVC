import { motion } from "motion/react";
import { useSchoolStatistics } from "../hooks/useSchoolStatistics";
import {
  getSchoolStatSectionLabel,
  type SchoolStatSection,
} from "../services/schoolStatisticsApi";
import { Icon, type IconName } from "./Icon";

interface SchoolStatisticsSectionProps {
  schoolSection: SchoolStatSection;
  pageTitle: string;
  sectionId: string;
  sectionIndex: number;
  shouldReduceMotion: boolean | null;
}

export function SchoolStatisticsSection({
  schoolSection,
  pageTitle,
  sectionId,
  sectionIndex,
  shouldReduceMotion,
}: SchoolStatisticsSectionProps) {
  const { statistics, loading, error, reload } =
    useSchoolStatistics(schoolSection);
  const sectionLabel = getSchoolStatSectionLabel(schoolSection);

  const cards: ReadonlyArray<{
    key: string;
    label: string;
    value: number;
    icon: IconName;
  }> = statistics
    ? [
        {
          key: "students",
          label: "TOTAL STUDENTS",
          value: statistics.totalStudents,
          icon: "graduation",
        },
        {
          key: "teachers",
          label: "TOTAL TEACHERS",
          value: statistics.totalTeachers,
          icon: "user",
        },
        {
          key: "classes",
          label: "TOTAL CLASSES",
          value: statistics.totalClasses,
          icon: "book",
        },
      ]
    : [];

  return (
    <motion.section
      id={sectionId}
      data-testid="school-statistics-section"
      data-school-section={schoolSection}
      initial={shouldReduceMotion || false ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: 0.5,
        delay: shouldReduceMotion || false ? 0 : 0.1,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={`!scroll-mt-24 sm:!scroll-mt-28 lg:!scroll-mt-44 min-w-0 max-w-full rounded-2xl border border-school-navy/8 p-4 shadow-[0_10px_35px_rgba(11,23,54,0.04)] sm:rounded-3xl sm:p-10 ${
        sectionIndex % 2 === 0 ? "bg-white" : "bg-school-cream-alt"
      }`}
    >
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
        {pageTitle}
      </p>
      <h2 className="mt-2 font-serif text-2xl font-bold text-school-navy break-words sm:text-3xl">
        School Statistics
      </h2>

      {loading && !statistics ? (
        <div
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5 lg:gap-6"
          aria-busy="true"
          aria-label={`Loading ${sectionLabel} school statistics`}
        >
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="animate-pulse rounded-2xl border border-school-navy/8 bg-school-cream/75 px-5 py-6 sm:px-6 sm:py-7"
            >
              <div className="mx-auto h-11 w-11 rounded-xl bg-school-navy/10" />
              <div className="mx-auto mt-4 h-9 w-20 rounded bg-school-navy/10" />
              <div className="mx-auto mt-3 h-3.5 w-28 rounded bg-school-navy/8" />
            </div>
          ))}
        </div>
      ) : error && !statistics ? (
        <div className="mt-6 rounded-2xl border border-school-navy/10 bg-school-cream/50 px-6 py-8 text-center">
          <p
            role="status"
            className="text-sm font-medium text-school-muted sm:text-base"
          >
            School statistics are temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={() => void reload()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-navy px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-school-navy-light"
          >
            Retry
          </button>
        </div>
      ) : !statistics ? (
        <div
          data-testid="school-stats-empty"
          className="mt-6 rounded-2xl border border-dashed border-school-navy/15 bg-school-cream/50 px-6 py-8 text-center"
        >
          <Icon name="chart" className="mx-auto h-8 w-8 text-school-gold/60" />
          <p className="mt-2.5 text-sm font-medium text-school-muted sm:text-base">
            School statistics for {sectionLabel} have not been added yet.
          </p>
        </div>
      ) : (
        <div
          data-testid="school-stats-grid"
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5 lg:gap-6"
        >
          {cards.map((card) => (
            <article
              key={card.key}
              data-testid="school-stat-card"
              className="flex h-full min-w-0 flex-col items-center justify-center rounded-2xl border border-school-navy/10 bg-school-cream/75 px-5 py-6 text-center shadow-[0_6px_18px_rgba(11,23,54,0.04)] transition-colors duration-200 hover:border-school-gold/40 sm:px-6 sm:py-7"
            >
              <div
                aria-hidden="true"
                className="mb-4 h-0.5 w-10 rounded-full bg-school-gold/60"
              />
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-school-gold/25 bg-school-gold/10 text-school-gold">
                <Icon name={card.icon} className="h-5 w-5" />
              </span>
              <p
                data-testid="school-stat-value"
                className="mt-4 font-serif text-3xl font-bold tracking-tight text-school-navy tabular-nums sm:text-4xl"
              >
                {card.value}
              </p>
              <h3 className="mt-2 text-xs font-bold uppercase tracking-[0.16em] text-school-muted sm:text-[13px]">
                {card.label}
              </h3>
            </article>
          ))}
        </div>
      )}
    </motion.section>
  );
}
