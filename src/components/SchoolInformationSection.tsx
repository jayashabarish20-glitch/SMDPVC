import { useId, useRef, useState, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { useSchoolInformation } from "../hooks/useSchoolInformation";
import {
  getSchoolInfoSectionLabel,
  type SchoolInfoCategoryKey,
  type SchoolInfoSectionKey,
} from "../services/schoolInformationApi";
import { Icon, type IconName } from "./Icon";

interface SchoolInformationSectionProps {
  schoolSection: SchoolInfoSectionKey;
  pageTitle: string;
  sectionId: string;
  sectionIndex: number;
  shouldReduceMotion: boolean | null;
}

const INFO_CARDS: ReadonlyArray<{
  key: SchoolInfoCategoryKey;
  label: string;
  icon: IconName;
}> = [
  { key: "timings", label: "School Timings", icon: "clock" },
  { key: "uniform", label: "School Uniform", icon: "shirt" },
  { key: "rules", label: "Rules & Regulations", icon: "clipboard" },
];

export function SchoolInformationSection({
  schoolSection,
  pageTitle,
  sectionId,
  sectionIndex,
  shouldReduceMotion,
}: SchoolInformationSectionProps) {
  const [activeCategory, setActiveCategory] =
    useState<SchoolInfoCategoryKey>("timings");
  const { info, hasLoaded, loading, error, reload } =
    useSchoolInformation(schoolSection);
  const sectionLabel = getSchoolInfoSectionLabel(schoolSection);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % INFO_CARDS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + INFO_CARDS.length) % INFO_CARDS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = INFO_CARDS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetCard = INFO_CARDS[nextIndex];
      setActiveCategory(targetCard.key);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const activeTabId = `${baseId}-tab-${activeCategory}`;
  const panelId = `${baseId}-panel-${activeCategory}`;

  return (
    <motion.section
      id={sectionId}
      data-testid="school-information-section"
      data-school-section={schoolSection}
      initial={shouldReduceMotion || false ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: 0.45,
        delay: shouldReduceMotion || false ? 0 : 0.08,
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
        School Information
      </h2>

      {/* Three Selectable Cards */}
      <div
        role="tablist"
        aria-label={`${sectionLabel} School Information categories`}
        className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-4"
      >
        {INFO_CARDS.map((card, idx) => {
          const isSelected = activeCategory === card.key;
          const tabId = `${baseId}-tab-${card.key}`;
          const controlledPanelId = `${baseId}-panel-${card.key}`;
          return (
            <button
              key={card.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={controlledPanelId}
              data-testid={`school-info-card-${card.key}`}
              onClick={() => setActiveCategory(card.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`group relative flex min-w-0 items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors duration-200 sm:rounded-2xl sm:px-5 sm:py-4 ${
                isSelected
                  ? "border-school-navy bg-school-navy text-white shadow-[0_8px_22px_rgba(11,23,54,0.12)]"
                  : "border-school-navy/12 bg-white text-school-navy hover:border-school-gold/50 hover:bg-school-cream"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                    isSelected
                      ? "border-school-gold/40 bg-school-gold/20 text-school-gold-light"
                      : "border-school-navy/10 bg-school-cream-alt text-school-gold group-hover:border-school-gold/30"
                  }`}
                >
                  <Icon name={card.icon} className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <span className="min-w-0 font-serif text-base font-bold leading-snug break-words sm:text-[17px]">
                  {card.label}
                </span>
              </div>
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
                  isSelected
                    ? "bg-school-gold-light"
                    : "bg-school-navy/15 group-hover:bg-school-gold/50"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Selected Category Content Panel */}
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={activeTabId}
        tabIndex={0}
        data-testid="school-info-panel"
        data-active-category={activeCategory}
        className="mt-5 min-w-0 max-w-full rounded-2xl border border-school-navy/10 bg-white p-4 shadow-[0_6px_20px_rgba(11,23,54,0.04)] sm:mt-6 sm:p-6"
      >
        {loading && !hasLoaded ? (
          <div
            className="space-y-3 py-2"
            aria-busy="true"
            aria-label={`Loading ${sectionLabel} school information`}
          >
            <div className="h-5 w-44 animate-pulse rounded bg-school-navy/10" />
            <div className="h-24 w-full animate-pulse rounded-xl bg-school-cream-alt" />
          </div>
        ) : error && !hasLoaded ? (
          <div className="rounded-xl border border-school-navy/10 bg-school-cream/60 px-5 py-7 text-center">
            <p
              role="status"
              className="text-sm font-medium text-school-muted sm:text-base"
            >
              School information is temporarily unavailable.
            </p>
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-navy px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-school-navy-light"
            >
              Retry
            </button>
          </div>
        ) : activeCategory === "timings" ? (
          info.timings.length === 0 && !info.timingsNote ? (
            <EmptyCategoryState
              testId="school-info-timings-empty"
              icon="clock"
              message={`School timings for ${sectionLabel} are not currently published.`}
            />
          ) : (
            <div className="space-y-4">
              {info.timings.length > 0 && (
                <div className="w-full max-w-full overflow-x-auto rounded-xl border border-school-navy/10">
                  <table
                    data-testid="school-info-timings-table"
                    className="w-full min-w-[300px] border-collapse text-left"
                  >
                    <thead>
                      <tr className="bg-school-navy text-xs font-bold uppercase tracking-[0.14em] text-school-gold-light">
                        <th scope="col" className="px-4 py-3 sm:px-6 sm:py-3.5">
                          Class
                        </th>
                        <th scope="col" className="px-4 py-3 sm:px-6 sm:py-3.5">
                          Timings
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-school-navy/8 text-sm sm:text-base">
                      {info.timings.map((row, idx) => (
                        <tr
                          key={row.id}
                          className={
                            idx % 2 === 0 ? "bg-white" : "bg-school-cream/55"
                          }
                        >
                          <td className="px-4 py-3.5 font-semibold text-school-navy sm:px-6">
                            {row.classLabel}
                          </td>
                          <td className="px-4 py-3.5 font-medium text-school-navy/90 tabular-nums sm:px-6">
                            {row.timings}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {info.timingsNote && (
                <div
                  data-testid="school-info-timings-note"
                  className="flex items-start gap-2.5 rounded-xl border border-school-gold/30 bg-school-cream px-4 py-3 text-sm font-semibold leading-relaxed text-school-navy sm:px-5"
                >
                  <Icon
                    name="clock"
                    className="mt-0.5 h-4 w-4 shrink-0 text-school-gold"
                  />
                  <span>{info.timingsNote}</span>
                </div>
              )}
            </div>
          )
        ) : activeCategory === "uniform" ? (
          info.uniforms.length === 0 ? (
            <EmptyCategoryState
              testId="school-info-uniform-empty"
              icon="shirt"
              message={`School uniform details for ${sectionLabel} are not currently published.`}
            />
          ) : (
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-school-muted sm:hidden">
                <span>Swipe horizontally to view full uniform table</span>
                <Icon name="arrow" className="h-3.5 w-3.5" />
              </p>
              <div className="w-full max-w-full overflow-x-auto rounded-xl border border-school-navy/10">
                <table
                  data-testid="school-info-uniform-table"
                  className="w-full min-w-[580px] border-collapse text-left"
                >
                  <thead>
                    <tr className="bg-school-navy text-xs font-bold uppercase tracking-[0.14em] text-school-gold-light">
                      <th scope="col" className="px-3.5 py-3 sm:px-5 sm:py-3.5">
                        CLASS
                      </th>
                      <th scope="col" className="px-3.5 py-3 sm:px-5 sm:py-3.5">
                        DAY
                      </th>
                      <th scope="col" className="px-3.5 py-3 sm:px-5 sm:py-3.5">
                        BOYS
                      </th>
                      <th scope="col" className="px-3.5 py-3 sm:px-5 sm:py-3.5">
                        GIRLS
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-school-navy/10 align-top text-sm">
                    {info.uniforms.map((entry, idx) => (
                      <tr
                        key={entry.id}
                        className={
                          idx % 2 === 0 ? "bg-white" : "bg-school-cream/55"
                        }
                      >
                        <td className="px-3.5 py-3 font-semibold text-school-navy sm:px-5 sm:py-3.5">
                          {entry.classLabel}
                        </td>
                        <td className="px-3.5 py-3 font-medium text-school-navy/90 sm:px-5 sm:py-3.5">
                          {entry.day}
                        </td>
                        <td className="px-3.5 py-3 text-school-navy/90 sm:px-5 sm:py-3.5">
                          <ul className="space-y-1">
                            {entry.boys.map((item, itemIdx) => (
                              <li
                                key={`${entry.id}-b-${itemIdx}`}
                                className="flex items-start gap-2"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-school-gold"
                                />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="px-3.5 py-3 text-school-navy/90 sm:px-5 sm:py-3.5">
                          <ul className="space-y-1">
                            {entry.girls.map((item, itemIdx) => (
                              <li
                                key={`${entry.id}-g-${itemIdx}`}
                                className="flex items-start gap-2"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-school-gold"
                                />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : info.rules.length === 0 ? (
          <EmptyCategoryState
            testId="school-info-rules-empty"
            icon="clipboard"
            message={`Rules and regulations for ${sectionLabel} are not currently published.`}
          />
        ) : (
          <ol
            data-testid="school-info-rules-list"
            className="space-y-3"
          >
            {info.rules.map((rule, idx) => (
              <li
                key={rule.id}
                className="flex items-start gap-3.5 rounded-xl border border-school-navy/8 bg-school-cream/55 px-4 py-3.5 sm:px-5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-school-navy text-xs font-bold text-school-gold-light tabular-nums">
                  {idx + 1}
                </span>
                <p className="min-w-0 flex-1 text-sm leading-relaxed text-school-navy sm:text-base [overflow-wrap:anywhere]">
                  {rule.text}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </motion.section>
  );
}

function EmptyCategoryState({
  testId,
  icon,
  message,
}: {
  testId: string;
  icon: IconName;
  message: string;
}) {
  return (
    <div
      data-testid={testId}
      className="rounded-xl border border-dashed border-school-navy/15 bg-school-cream/50 px-6 py-8 text-center"
    >
      <Icon name={icon} className="mx-auto h-7 w-7 text-school-gold/60" />
      <p className="mt-2.5 text-sm font-medium text-school-muted sm:text-base">
        {message}
      </p>
    </div>
  );
}
