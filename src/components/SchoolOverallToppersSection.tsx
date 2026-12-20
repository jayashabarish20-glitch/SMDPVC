import { useEffect, useMemo, useState } from 'react';
import { useToppers, type Topper } from '../hooks/useToppers';
import { sortOverallToppers } from '../utils/topperSorting';
import { Icon } from './Icon';

interface SchoolOverallToppersSectionProps {
  gradeLevel: 'nursery' | 'primary';
}

export function SchoolOverallToppersSection({
  gradeLevel,
}: SchoolOverallToppersSectionProps) {
  const { toppers, loading, error } = useToppers(gradeLevel);
  const [currentYearIndex, setCurrentYearIndex] = useState(0);

  const overallToppers = useMemo(
    () =>
      toppers.filter(
        (t) =>
          t.grade_level === gradeLevel &&
          t.rank !== null &&
          t.rank !== undefined &&
          t.subject === null,
      ),
    [gradeLevel, toppers],
  );

  const academicYears = useMemo(() => {
    const years = new Set<string>();
    overallToppers.forEach((t) => {
      const year = t.academic_year?.trim();
      if (year) {
        years.add(year);
      }
    });
    return Array.from(years).sort().reverse();
  }, [overallToppers]);

  useEffect(() => {
    setCurrentYearIndex(0);
  }, [academicYears.length, gradeLevel]);

  if (loading) {
    return (
      <div className="mt-6">
        <div className="py-10 text-center text-sm text-school-muted">
          Loading overall toppers...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mt-6">
        <div
          role="status"
          className="rounded-2xl border border-school-navy/8 bg-white/70 px-6 py-8 text-center text-sm text-school-muted"
        >
          Overall toppers are temporarily unavailable.
        </div>
      </div>
    );
  }

  if (overallToppers.length === 0) {
    return (
      <div className="mt-6">
        <div className="rounded-2xl border border-school-navy/8 bg-white/70 px-6 py-8 text-center text-sm text-school-muted">
          Overall toppers are not available yet.
        </div>
      </div>
    );
  }

  const currentYear = academicYears[currentYearIndex] ?? null;
  const toppersForYear = sortOverallToppers(
    currentYear
      ? overallToppers.filter((t) => t.academic_year?.trim() === currentYear)
      : overallToppers,
  );

  const goNext = () =>
    setCurrentYearIndex((idx) => (idx + 1) % academicYears.length);
  const goPrev = () =>
    setCurrentYearIndex(
      (idx) => (idx - 1 + academicYears.length) % academicYears.length,
    );

  return (
    <div className="mt-6">
      {academicYears.length > 1 ? (
        <div className="mb-8 sm:mb-10 flex items-center justify-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={goPrev}
            className="shrink-0 rounded-full bg-school-gold p-2.5 sm:p-3 text-school-navy hover:bg-school-gold-hover transition-colors"
            aria-label="Previous year"
          >
            <Icon name="arrow" className="h-5 w-5 rotate-180" />
          </button>

          <div className="min-w-0 flex-1 max-w-[220px] text-center">
            <span className="text-base sm:text-lg font-semibold text-school-navy break-words">
              {currentYear}
            </span>
            <div className="mt-1 text-xs text-school-muted">
              {currentYearIndex + 1} of {academicYears.length}
            </div>
          </div>

          <button
            type="button"
            onClick={goNext}
            className="shrink-0 rounded-full bg-school-gold p-2.5 sm:p-3 text-school-navy hover:bg-school-gold-hover transition-colors"
            aria-label="Next year"
          >
            <Icon name="arrow" className="h-5 w-5" />
          </button>
        </div>
      ) : (
        currentYear && (
          <div className="mb-6 flex items-center justify-center">
            <span className="inline-block rounded-full border border-school-navy/15 bg-white px-4 py-1 text-xs font-semibold text-school-navy">
              Academic Year {currentYear}
            </span>
          </div>
        )
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 sm:gap-8">
        {toppersForYear.map((topper) => (
          <OverallTopperCard key={topper.id} topper={topper} />
        ))}
      </div>
    </div>
  );
}

interface OverallTopperCardProps {
  topper: Topper;
}

function OverallTopperCard({ topper }: OverallTopperCardProps) {
  const rank = Number(topper.rank);

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-school-navy/5 bg-white p-4 sm:p-6 shadow-md transition-shadow hover:shadow-lg">
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6 lg:gap-4 xl:gap-6">
        {/* RANK AND MEDAL */}
        <div className="flex flex-shrink-0 flex-row items-center justify-center gap-3 border-b border-school-navy/10 pb-3 sm:flex-col sm:gap-0 sm:border-b-0 sm:pb-0 sm:pt-2">
          <div className="text-sm font-bold text-school-navy sm:mb-2">
            Rank {rank}
          </div>
          <MedalComponent rank={rank} />
        </div>

        {/* VERTICAL DIVIDER */}
        <div className="hidden w-px shrink-0 bg-school-navy/10 sm:block" />

        {/* STUDENT INFORMATION */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left lg:gap-3 xl:gap-4">
          <div className="flex-shrink-0">
            {topper.media?.imageUrl ? (
              <img
                src={topper.media.imageUrl}
                alt={topper.student_name}
                className="aspect-[4/5] w-28 rounded-xl border-2 border-school-navy/10 object-cover object-top sm:h-40 sm:w-32 sm:aspect-auto lg:h-32 lg:w-24 xl:h-40 xl:w-32"
              />
            ) : (
              <div className="flex aspect-[4/5] w-28 items-center justify-center rounded-xl border-2 border-school-navy/10 bg-gray-100 sm:h-40 sm:w-32 sm:aspect-auto lg:h-32 lg:w-24 xl:h-40 xl:w-32">
                <Icon name="image" className="h-10 w-10 text-school-muted" />
              </div>
            )}
          </div>

          <div className="flex w-full min-w-0 flex-1 flex-col justify-start">
            <h3 className="font-serif text-lg font-bold text-school-navy break-words [overflow-wrap:anywhere]">
              {topper.student_name}
            </h3>

            <p className="mt-2 text-base font-bold text-school-navy break-words [overflow-wrap:anywhere]">
              {topper.score}
            </p>

            {topper.achievement && (
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-school-muted break-words [overflow-wrap:anywhere]">
                {topper.achievement}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface MedalComponentProps {
  rank: number;
}

function MedalComponent({ rank }: MedalComponentProps) {
  const medalColors: Record<number, { medal: string; ribbon: string }> = {
    1: { medal: '#FFD700', ribbon: '#DC143C' },
    2: { medal: '#C0C0C0', ribbon: '#808080' },
    3: { medal: '#CD7F32', ribbon: '#8B4513' },
  };

  const colors = medalColors[rank] ?? {
    medal: '#E2E8F0',
    ribbon: '#0B1736',
  };

  return (
    <svg
      viewBox="0 0 80 100"
      className="h-[60px] w-[48px] drop-shadow-lg sm:h-[100px] sm:w-[80px] lg:h-[76px] lg:w-[60px] xl:h-[100px] xl:w-[80px]"
    >
      <rect x="20" y="0" width="8" height="30" fill={colors.ribbon} rx="2" />
      <rect x="52" y="0" width="8" height="30" fill={colors.ribbon} rx="2" />
      <circle cx="40" cy="55" r="20" fill={colors.medal} />
      <circle
        cx="40"
        cy="55"
        r="20"
        fill="none"
        stroke="rgba(0,0,0,0.1)"
        strokeWidth="1"
      />
      <circle
        cx="40"
        cy="55"
        r="18"
        fill="none"
        stroke="rgba(255,255,255,0.3)"
        strokeWidth="1"
      />
      <circle
        cx="40"
        cy="55"
        r="16"
        fill="none"
        stroke="rgba(0,0,0,0.05)"
        strokeWidth="0.5"
        strokeDasharray="3,2"
      />
      <text
        x="40"
        y="62"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={rank >= 10 ? '22' : '28'}
        fontWeight="bold"
        fill="rgba(0,0,0,0.8)"
        fontFamily="serif"
      >
        {rank}
      </text>
    </svg>
  );
}
