import { motion, useReducedMotion } from "motion/react";
import { leadershipProfiles } from "../homepageContent";
import { usePublicLeadershipProfiles } from "../hooks/usePublicLeadershipProfiles";
import { Icon } from "./Icon";

export function Leadership() {
  const shouldReduceMotion = useReducedMotion();
  const { profiles: apiProfiles, error } = usePublicLeadershipProfiles();

  // Use API profiles if available, otherwise fall back to static placeholders
  const profiles = apiProfiles.length > 0
    ? apiProfiles.map((profile) => ({
        id: profile.id,
        name: profile.name,
        designation: profile.designation,
        category: profile.category || "",
        shortBio: profile.short_bio || "",
        message: profile.message || "",
        photo: profile.media?.imageUrl || null,
        isActive: profile.is_active,
        displayOrder: profile.display_order,
      }))
    : leadershipProfiles
        .filter((profile) => profile.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <section id="leadership" className="scroll-mt-20 bg-white py-24 lg:py-36">
      <div className="mx-auto max-w-7xl px-6 lg:px-16">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, x: -24 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{
            duration: 0.65,
            delay: shouldReduceMotion ? 0 : 0.45,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="mx-auto mb-14 max-w-3xl text-center"
        >
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-school-gold">
            Leadership
          </p>
          <h2 className="mt-3 font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl">
            Meet Our School Leaders
          </h2>
          {error && (
            <p role="status" className="mt-3 text-sm text-school-muted">
              Saved leadership profiles are temporarily unavailable.
            </p>
          )}
        </motion.div>

        {profiles.length === 0 ? (
          <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-school-navy/15 bg-school-cream/60 px-6 py-10 text-center">
            <Icon name="graduation" className="mx-auto h-9 w-9 text-school-gold/60" />
            <p className="mt-3 text-sm font-medium text-school-muted sm:text-base">
              No leadership profiles available yet.
            </p>
          </div>
        ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {profiles.map((profile, index) => (
            <motion.article
              key={profile.id}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: 0.55,
                delay: shouldReduceMotion ? 0 : 0.65 + index * 0.12,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={shouldReduceMotion ? undefined : { y: -6 }}
              className="group overflow-hidden rounded-3xl border border-school-navy/8 bg-school-cream shadow-[0_10px_35px_rgba(11,23,54,0.05)] transition-shadow duration-300 hover:border-school-gold/40 hover:shadow-[0_20px_45px_rgba(11,23,54,0.12)]"
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-school-navy via-school-navy-light to-school-deep">
                {profile.photo ? (
                  <img
                    src={profile.photo}
                    alt={`${profile.name}, ${profile.designation}`}
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-white/80">
                    <span className="flex h-16 w-16 items-center justify-center rounded-full border border-school-gold/40 bg-white/5 text-school-gold transition-transform duration-300 group-hover:scale-105">
                      <Icon name="graduation" className="h-8 w-8" />
                    </span>
                  </div>
                )}
                <span className="absolute left-5 top-5 rounded-full border border-white/20 bg-school-navy/85 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] text-school-gold-light backdrop-blur-sm">
                  {profile.category}
                </span>
              </div>

              <div className="p-6 sm:p-7">
                <h3 className="font-serif text-xl font-bold text-school-navy">
                  {profile.name}
                </h3>
                <p className="mt-1 text-xs font-bold uppercase tracking-[0.12em] text-school-gold-hover">
                  {profile.designation}
                </p>
                {profile.shortBio && (
                  <p className="mt-4 text-sm leading-relaxed text-school-muted">
                    {profile.shortBio}
                  </p>
                )}
                {profile.message && (
                  <blockquote className="mt-5 border-l-2 border-school-gold pl-4 text-sm italic leading-relaxed text-school-muted">
                    {profile.message}
                  </blockquote>
                )}
              </div>
            </motion.article>
          ))}
        </div>
        )}
      </div>
    </section>
  );
}
