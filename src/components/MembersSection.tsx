import { motion, useReducedMotion } from "motion/react";
import { useSchoolMembers } from "../hooks/useSchoolMembers";
import { splitMemberDisplay } from "../services/schoolMembersApi";
import { Icon } from "./Icon";

export function MembersSection() {
  const shouldReduceMotion = useReducedMotion();
  const { members, loading, error, reload } = useSchoolMembers();

  return (
    <section
      id="members"
      aria-labelledby="members-heading"
      className="relative scroll-mt-28 border-t border-school-navy/8 bg-white py-20 sm:scroll-mt-32 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-16">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mb-12 max-w-3xl text-center"
        >
          <div
            aria-hidden="true"
            className="mx-auto mb-3 h-0.5 w-12 rounded-full bg-school-gold"
          />
          <h2
            id="members-heading"
            className="font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl"
          >
            Members
          </h2>
        </motion.div>

        {loading && members.length === 0 ? (
          <div
            className="mx-auto grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:gap-6"
            aria-busy="true"
            aria-label="Loading Members"
          >
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="animate-pulse rounded-2xl border border-school-navy/10 bg-school-cream/70 px-5 py-4 sm:px-6 sm:py-5"
              >
                <div className="h-5 w-3/4 rounded bg-school-navy/10" />
              </div>
            ))}
          </div>
        ) : error && members.length === 0 ? (
          <div className="mx-auto max-w-3xl rounded-2xl border border-school-navy/10 bg-school-cream/60 px-6 py-10 text-center">
            <p
              role="status"
              className="text-sm font-medium text-school-muted sm:text-base"
            >
              Member records are temporarily unavailable.
            </p>
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-school-navy px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-school-navy-light"
            >
              Retry
            </button>
          </div>
        ) : members.length === 0 ? (
          <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-school-navy/15 bg-school-cream/50 px-6 py-10 text-center">
            <Icon name="user" className="mx-auto h-9 w-9 text-school-gold/60" />
            <p className="mt-3 text-sm font-medium text-school-muted sm:text-base">
              No members added yet.
            </p>
          </div>
        ) : (
          <div
            data-testid="members-grid"
            className="mx-auto grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:gap-6"
          >
            {members.map((member, index) => {
              const { name, separator, qualification } = splitMemberDisplay(
                member.memberDetails,
              );
              return (
                <motion.article
                  key={member.id}
                  data-testid="member-card"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{
                    duration: 0.4,
                    delay: shouldReduceMotion ? 0 : Math.min(index * 0.04, 0.2),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="flex min-w-0 items-center gap-3.5 rounded-2xl border border-school-navy/10 bg-school-cream/70 px-5 py-4 shadow-[0_4px_16px_rgba(11,23,54,0.04)] transition-all duration-200 hover:border-school-gold/45 hover:bg-school-cream hover:shadow-[0_10px_26px_rgba(11,23,54,0.08)] sm:px-6 sm:py-5"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-school-gold"
                  />
                  <p className="min-w-0 flex-1 text-[15px] leading-snug break-words [overflow-wrap:anywhere] sm:text-base lg:text-[17px]">
                    <span className="font-serif font-bold text-school-navy">
                      {name}
                    </span>
                    {qualification && (
                      <>
                        <span className="font-semibold text-school-gold-hover">
                          {separator}
                        </span>
                        <span className="font-medium text-school-muted">
                          {qualification}
                        </span>
                      </>
                    )}
                  </p>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
