import { useState, useMemo, useEffect } from 'react';
import { useToppers, type Topper } from '../hooks/useToppers';
import { mediaUrl } from '../utils/mediaUrl';
import { Icon } from './Icon';
import { sortOverallToppers } from '../utils/topperSorting';

interface AchieversSectionProps {
  gradeLevel: '10' | '12';
}

export function AchieversSection({ gradeLevel }: AchieversSectionProps) {
  const { toppers, loading } = useToppers(gradeLevel);
  const [currentYearIndex, setCurrentYearIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Group toppers by academic year
  const academicYears = useMemo(() => {
    const years = new Set<string>();
    toppers.forEach((t) => {
      if (t.academic_year) years.add(t.academic_year);
    });
    return Array.from(years).sort().reverse();
  }, [toppers]);

  const currentYear = academicYears[currentYearIndex] || null;

  // Reset year index when years change
  useEffect(() => {
    setCurrentYearIndex(0);
  }, [academicYears.length]);

  if (loading) {
    return (
      <div className="mt-6">
        <div className="text-center py-12 text-school-muted">Loading achievers...</div>
      </div>
    );
  }

  if (academicYears.length === 0) {
    return (
      <div className="mt-6">
        <div className="text-center py-12 text-school-muted">No results available yet.</div>
      </div>
    );
  }

  // Filter toppers by current year
  const toppersForYear = currentYear
    ? toppers.filter((t) => t.academic_year === currentYear)
    : [];

  const overallToppers = sortOverallToppers(
    toppersForYear.filter((t) => t.rank !== null && t.rank !== undefined),
  );
  const subjectWiseToppers = toppersForYear.filter((t) => t.subject !== null && t.subject !== undefined);

  // Filter subject-wise by search
  const filteredSubjectWise = subjectWiseToppers.filter((t) => {
    const matchesSearch =
      searchQuery === '' ||
      t.student_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.subject && t.subject.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSearch;
  });

  const goNext = () => setCurrentYearIndex((i) => (i + 1) % academicYears.length);
  const goPrev = () => setCurrentYearIndex((i) => (i - 1 + academicYears.length) % academicYears.length);

  return (
    <div className="mt-6">
      {/* Year Navigation */}
      {academicYears.length > 1 && (
        <div className="mb-8 sm:mb-12 flex items-center justify-center gap-2 sm:gap-4">
          <button
            onClick={goPrev}
            className="shrink-0 rounded-full bg-school-gold p-2.5 sm:p-3 text-school-navy hover:bg-school-gold-hover transition-colors"
            aria-label="Previous year"
          >
            <Icon name="arrow" className="h-5 w-5 rotate-180" />
          </button>

          <div className="text-center min-w-0 flex-1 max-w-[220px]">
            <span className="text-base sm:text-lg font-semibold text-school-navy break-words">
              {currentYear}
            </span>
            {academicYears.length > 1 && (
              <div className="text-xs text-school-muted mt-1">
                {currentYearIndex + 1} of {academicYears.length}
              </div>
            )}
          </div>

          <button
            onClick={goNext}
            className="shrink-0 rounded-full bg-school-gold p-2.5 sm:p-3 text-school-navy hover:bg-school-gold-hover transition-colors"
            aria-label="Next year"
          >
            <Icon name="arrow" className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Two-Column Layout: Desktop | One-Column: Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
        {/* LEFT COLUMN – OVERALL TOPPERS */}
        <div className="min-w-0 rounded-2xl bg-white p-4 sm:p-6 shadow-md">
          <h3 className="font-serif text-lg sm:text-xl font-bold text-school-navy mb-5 sm:mb-6 text-center">
            Overall Toppers
          </h3>

          {overallToppers.length > 0 ? (
            <div className="space-y-5 sm:space-y-6">
              {overallToppers.map((topper) => (
                <OverallTopperCard key={topper.id} topper={topper} gradeLevel={gradeLevel} />
              ))}
            </div>
          ) : (
            <p className="text-center text-school-muted py-6">No overall toppers for this year.</p>
          )}
        </div>

        {/* RIGHT COLUMN – SUBJECT-WISE TOPPERS */}
        <div className="min-w-0 rounded-2xl bg-white p-4 sm:p-6 shadow-md">
          <h3 className="font-serif text-lg sm:text-xl font-bold text-school-navy mb-5 sm:mb-6 text-center">
            Subject-wise Toppers
          </h3>

          {/* Search bar */}
          <div className="mb-5 sm:mb-6">
            <input
              type="text"
              placeholder="Search by name or subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-w-0 max-w-full px-3.5 py-2.5 sm:px-4 sm:py-2 border border-school-navy/20 rounded-lg text-base sm:text-sm focus:outline-none focus:border-school-gold"
            />
          </div>

          {/* Subject-wise list */}
          {filteredSubjectWise.length > 0 ? (
            <div className="space-y-4 max-h-96 overflow-y-auto overflow-x-hidden">
              {filteredSubjectWise.map((topper) => (
                <SubjectWiseCard key={topper.id} topper={topper} gradeLevel={gradeLevel} />
              ))}
            </div>
          ) : (
            <p className="text-center text-school-muted py-6">
              {searchQuery ? 'No matches found.' : 'No subject-wise toppers for this year.'}
            </p>
          )}
        </div>
      </div>

      {/* Empty state for current year */}
      {overallToppers.length === 0 && subjectWiseToppers.length === 0 && (
        <div className="text-center py-12 text-school-muted">
          <p>No achievers available for {currentYear}</p>
        </div>
      )}
    </div>
  );
}

interface OverallTopperCardProps {
  topper: any;
  gradeLevel: '10' | '12';
}

function OverallTopperCard({ topper, gradeLevel }: OverallTopperCardProps) {
  const rank = Number(topper.rank);

  return (
    <div className="min-w-0 max-w-full overflow-hidden bg-white rounded-2xl border border-school-navy/5 p-4 sm:p-6 shadow-md hover:shadow-lg transition-shadow">
      {/* Vertical layout on mobile (< sm); Medal LEFT | Student Info RIGHT on sm+ */}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6 lg:gap-4 xl:gap-6">
        {/* RANK AND MEDAL */}
        <div className="flex-shrink-0 flex flex-row items-center justify-center gap-3 pb-3 border-b border-school-navy/10 sm:border-b-0 sm:pb-0 sm:flex-col sm:gap-0 sm:pt-2">
          <div className="text-sm font-bold text-school-navy sm:mb-2">Rank {rank}</div>
          <MedalComponent rank={rank} />
        </div>

        {/* VERTICAL DIVIDER (sm+ horizontal layout) */}
        <div className="hidden sm:block w-px shrink-0 bg-school-navy/10" />

        {/* STUDENT INFORMATION */}
        <div className="flex-1 min-w-0 flex flex-col items-center text-center gap-4 sm:flex-row sm:items-start sm:text-left lg:gap-3 xl:gap-4">
          {/* Student Photo */}
          <div className="flex-shrink-0">
            {topper.media?.imageUrl ? (
              <img
                src={topper.media.imageUrl}
                alt={topper.student_name}
                className="w-28 aspect-[4/5] sm:h-40 sm:w-32 sm:aspect-auto lg:h-32 lg:w-24 xl:h-40 xl:w-32 rounded-xl object-cover object-top border-2 border-school-navy/10"
              />
            ) : (
              <div className="w-28 aspect-[4/5] sm:h-40 sm:w-32 sm:aspect-auto lg:h-32 lg:w-24 xl:h-40 xl:w-32 rounded-xl bg-gray-100 flex items-center justify-center border-2 border-school-navy/10">
                <Icon name="image" className="h-10 w-10 text-school-muted" />
              </div>
            )}
          </div>

          {/* Student Details */}
          <div className="w-full flex-1 min-w-0 flex flex-col justify-start">
            <h4 className="font-serif text-lg font-bold text-school-navy break-words [overflow-wrap:anywhere]">
              {topper.student_name}
            </h4>

            {gradeLevel === '12' && topper.stream && (
              <p className="text-sm text-school-muted mt-1 break-words [overflow-wrap:anywhere]">{topper.stream}</p>
            )}

            <p className="text-base font-bold text-school-navy mt-3 break-words [overflow-wrap:anywhere]">{topper.score}</p>

            {topper.centums_scored > 0 && (
              <div className="mt-3 pt-3 border-t border-school-navy/10">
                <p className="text-sm font-semibold text-school-navy">
                  Centum: {topper.centums_scored}
                </p>
                {topper.centum_subjects && topper.centum_subjects.length > 0 && (
                  <div className="mt-2 flex flex-wrap justify-center sm:justify-start gap-2">
                    {topper.centum_subjects.map((subject: string, idx: number) => (
                      <span
                        key={idx}
                        className="inline-block max-w-full px-2 py-1 bg-school-gold/10 text-xs rounded text-school-navy font-medium break-words"
                      >
                        {subject}
                      </span>
                    ))}
                  </div>
                )}
              </div>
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
    <svg viewBox="0 0 80 100" className="h-[60px] w-[48px] sm:h-[100px] sm:w-[80px] lg:h-[76px] lg:w-[60px] xl:h-[100px] xl:w-[80px] drop-shadow-lg">
      {/* Ribbons */}
      <rect x="20" y="0" width="8" height="30" fill={colors.ribbon} rx="2" />
      <rect x="52" y="0" width="8" height="30" fill={colors.ribbon} rx="2" />

      {/* Medal circle */}
      <circle cx="40" cy="55" r="20" fill={colors.medal} />

      {/* Medal inner edge (embossed effect) */}
      <circle cx="40" cy="55" r="20" fill="none" stroke="rgba(0,0,0,0.1)" strokeWidth="1" />
      <circle cx="40" cy="55" r="18" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />

      {/* Medal ridges */}
      <circle cx="40" cy="55" r="16" fill="none" stroke="rgba(0,0,0,0.05)" strokeWidth="0.5" strokeDasharray="3,2" />

      {/* Rank number in center */}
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

export interface SubjectWiseCardProps {
  topper: Topper;
  gradeLevel: '10' | '12';
}

export function SubjectWiseCard({ topper, gradeLevel }: SubjectWiseCardProps) {
  const photoUrl = mediaUrl(topper.media);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const showPhoto = Boolean(photoUrl && failedPhotoUrl !== photoUrl);

  return (
    <div className="min-w-0 max-w-full bg-gray-50 rounded-lg p-3.5 sm:p-4 border border-school-navy/5 hover:shadow-sm transition-shadow">
      <div className={showPhoto ? 'flex items-start gap-3' : undefined}>
        {showPhoto && photoUrl && (
          <div className="shrink-0">
            <img
              src={photoUrl}
              alt={topper.student_name}
              loading="lazy"
              onError={() => setFailedPhotoUrl(photoUrl)}
              className="h-14 w-12 sm:h-16 sm:w-14 rounded-md object-cover object-top border border-school-navy/10 bg-white"
            />
          </div>
        )}

        {/* Details */}
        <div className="w-full min-w-0 flex-1">
          <h4 className="font-semibold text-sm text-school-navy break-words [overflow-wrap:anywhere]">
            {topper.student_name}
          </h4>

          <div className="mt-1.5 space-y-0.5 text-xs text-school-muted [overflow-wrap:anywhere]">
            {topper.class_name && (
              <p>
                <span className="font-semibold text-school-navy">Class:</span> {topper.class_name}
              </p>
            )}

            {topper.section && (
              <p>
                <span className="font-semibold text-school-navy">Section:</span> {topper.section}
              </p>
            )}

            {gradeLevel === '12' && topper.stream && (
              <p>
                <span className="font-semibold text-school-navy">Stream:</span> {topper.stream}
              </p>
            )}

            {topper.subject && (
              <p>
                <span className="font-semibold text-school-navy">Subject:</span> {topper.subject}
              </p>
            )}

            {topper.score && (
              <p>
                <span className="font-semibold text-school-navy">Marks:</span> {topper.score}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
