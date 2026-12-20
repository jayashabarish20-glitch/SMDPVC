import { motion, useReducedMotion } from "motion/react";
import { useSocietyMembers } from "../hooks/useSocietyMembers";
import { Icon } from "./Icon";
import { MediaImage } from "./MediaImage";

export function SocietyMembersSection() {
  const shouldReduceMotion = useReducedMotion();
  const { members, loading, error, reload } = useSocietyMembers();

  return (
    <section
      id="society-members"
      aria-labelledby="society-members-heading"
      className="relative scroll-mt-28 border-t border-school-navy/8 bg-school-cream py-20 sm:scroll-mt-32 lg:py-28"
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
            id="society-members-heading"
            className="font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl"
          >
            Society Members
          </h2>
        </motion.div>

        {loading && members.length === 0 ? (
          <div
            className="mx-auto grid max-w-3xl grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-3 lg:gap-6"
            aria-busy="true"
            aria-label="Loading Society Members"
          >
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div
                key={index}
                className="animate-pulse overflow-hidden rounded-2xl border border-school-navy/8 bg-white shadow-sm"
              >
                <div className="aspect-[4/5] w-full bg-school-cream-alt" />
                <div className="p-3.5 text-center sm:p-4 lg:p-5">
                  <div className="mx-auto h-4 w-2/3 rounded bg-school-navy/10" />
                </div>
              </div>
            ))}
          </div>
        ) : error && members.length === 0 ? (
          <div className="mx-auto max-w-3xl rounded-2xl border border-school-navy/10 bg-white/85 px-6 py-10 text-center">
            <p
              role="status"
              className="text-sm font-medium text-school-muted sm:text-base"
            >
              Society member records are temporarily unavailable.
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
          <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-school-navy/15 bg-white/70 px-6 py-10 text-center">
            <Icon name="user" className="mx-auto h-9 w-9 text-school-gold/60" />
            <p className="mt-3 text-sm font-medium text-school-muted sm:text-base">
              No society members added yet.
            </p>
          </div>
        ) : (
          <div
            data-testid="society-members-grid"
            className="mx-auto grid max-w-3xl grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-3 lg:gap-6"
          >
            {members.map((member, index) => (
              <motion.article
                key={member.id}
                data-testid="society-member-card"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{
                  duration: 0.45,
                  delay: shouldReduceMotion ? 0 : Math.min(index * 0.06, 0.24),
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={shouldReduceMotion ? undefined : { y: -4 }}
                className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-school-navy/10 bg-white shadow-[0_8px_24px_rgba(11,23,54,0.05)] transition-shadow duration-300 hover:border-school-gold/40 hover:shadow-[0_14px_32px_rgba(11,23,54,0.1)]"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden border-b border-school-navy/8 bg-school-cream-alt">
                  <MediaImage
                    src={member.imageUrl}
                    alt={member.imageAlt || member.memberName}
                    className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    fallback={
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-school-cream-alt to-school-cream text-school-muted">
                        <Icon
                          name="user"
                          className="h-10 w-10 text-school-navy/25 sm:h-11 sm:w-11"
                        />
                      </div>
                    }
                  />
                </div>

                <div className="flex flex-1 items-center justify-center p-3 text-center sm:p-4 lg:p-5">
                  <h3 className="font-serif text-sm font-bold leading-snug text-school-navy break-words [overflow-wrap:anywhere] sm:text-base lg:text-lg">
                    {member.memberName}
                  </h3>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
