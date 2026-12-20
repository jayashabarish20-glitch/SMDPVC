import { motion, useReducedMotion } from "motion/react";
import { useSchoolLandDonors } from "../hooks/useSchoolLandDonors";
import { splitDonorParagraphs } from "../services/schoolLandDonorsCore";
import { Icon } from "./Icon";
import { MediaImage } from "./MediaImage";

export function SchoolLandDonors() {
  const shouldReduceMotion = useReducedMotion();
  const { donors, loading, error } = useSchoolLandDonors();

  return (
    <section
      id="land-donors"
      aria-labelledby="land-donors-heading"
      className="relative scroll-mt-28 overflow-hidden border-t border-school-navy/8 bg-school-cream-alt py-16 sm:scroll-mt-32 sm:py-20 lg:py-28"
    >
      <div className="pointer-events-none absolute -left-36 top-12 h-80 w-80 rounded-full bg-school-gold/6 blur-3xl" />
      <div className="pointer-events-none absolute -right-36 bottom-12 h-80 w-80 rounded-full bg-school-navy/5 blur-3xl" />

      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-16">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, x: -24 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{
            duration: 0.6,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="mx-auto mb-10 max-w-3xl text-center sm:mb-12"
        >
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-school-gold">
            With Gratitude
          </p>
          <h2
            id="land-donors-heading"
            className="mt-3 font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl"
          >
            School Land Donors
          </h2>
          <p className="mt-4 text-base leading-relaxed text-school-muted">
            Honouring the generous individuals and families whose land
            donations established the foundation for our school community.
          </p>
        </motion.div>

        {loading ? (
          <div
            className="w-full space-y-10"
            aria-busy="true"
            aria-label="Loading School Land Donors"
          >
            {[0, 1].map((idx) => (
              <div key={idx} className="w-full py-6 first:pt-0">
                <div className="h-8 w-64 animate-pulse rounded-lg bg-school-navy/10" />
                <div className="mt-5 aspect-video w-full animate-pulse rounded-2xl bg-white/70" />
                <div className="mt-6 space-y-3">
                  <div className="h-4 w-full animate-pulse rounded bg-school-navy/8" />
                  <div className="h-4 w-5/6 animate-pulse rounded bg-school-navy/8" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="w-full rounded-2xl border border-school-navy/10 bg-white/80 px-6 py-12 text-center">
            <p
              role="status"
              className="text-sm font-medium text-school-muted sm:text-base"
            >
              School land donor records are temporarily unavailable.
            </p>
          </div>
        ) : donors.length === 0 ? (
          <div className="w-full rounded-2xl border border-dashed border-school-navy/15 bg-white/60 px-6 py-12 text-center">
            <Icon
              name="award"
              className="mx-auto h-9 w-9 text-school-gold/60"
            />
            <p className="mt-3 text-sm font-medium text-school-muted sm:text-base">
              No school land donor records available yet.
            </p>
          </div>
        ) : (
          <div className="w-full divide-y divide-school-navy/12">
            {donors.map((donor, index) => {
              const paragraphs = splitDonorParagraphs(donor.donorDetails);
              const isPortrait = Boolean(
                donor.imageWidth &&
                donor.imageHeight &&
                donor.imageHeight > donor.imageWidth
              );
              return (
                <motion.article
                  key={donor.id}
                  data-testid="school-land-donor-card"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{
                    duration: 0.5,
                    delay: shouldReduceMotion ? 0 : Math.min(index * 0.08, 0.32),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="w-full py-10 first:pt-0 last:pb-0 sm:py-14"
                >
                  {/* 1. Donor Name */}
                  <div className="mb-5 sm:mb-6">
                    <div
                      aria-hidden="true"
                      className="mb-3 h-0.5 w-12 rounded-full bg-school-gold"
                    />
                    <h3 className="font-serif text-2xl font-bold tracking-tight text-school-navy break-words [overflow-wrap:anywhere] sm:text-3xl lg:text-4xl">
                      {donor.donorName}
                    </h3>
                  </div>

                  {/* 2. Wide Horizontal Donor Photo (16:9 full available content width) */}
                  {donor.imageUrl && (
                    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-school-navy/10 bg-school-cream shadow-[0_12px_36px_rgba(11,23,54,0.08)]">
                      <MediaImage
                        src={donor.imageUrl}
                        alt={donor.imageAlt || donor.donorName}
                        className={`h-full w-full ${
                          isPortrait ? "object-contain" : "object-cover"
                        }`}
                        fallback={
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-school-muted">
                            <Icon
                              name="image"
                              className="h-10 w-10 text-school-gold/50"
                            />
                            <span className="text-xs font-medium">
                              Donor photograph unavailable
                            </span>
                          </div>
                        }
                      />
                    </div>
                  )}

                  {/* 3. Donor Details (Full available content width, multi-paragraph) */}
                  {paragraphs.length > 0 && (
                    <div className="mt-6 w-full space-y-4 text-sm leading-relaxed text-school-muted sm:mt-7 sm:text-base sm:leading-7">
                      {paragraphs.map((paragraph, pIdx) => (
                        <p
                          key={pIdx}
                          className="whitespace-pre-line break-words [overflow-wrap:anywhere]"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  )}
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
