import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import campusBackdrop from "../../assests/images/School intro image1.jpeg";
import { Icon } from "./Icon";

interface FactItem {
  value: string;
  label: string;
  icon: ReactNode;
}

function EducatorsIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.8}
      className={className}
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

const importantFacts: readonly FactItem[] = [
  {
    value: "12000+",
    label: "STUDENTS",
    icon: <Icon name="graduation" className="h-7 w-7" />,
  },
  {
    value: "500+",
    label: "TEACHERS",
    icon: <EducatorsIcon className="h-7 w-7" />,
  },
  {
    value: "50",
    label: "YEARS OF EXCELLENCE",
    icon: <Icon name="award" className="h-7 w-7" />,
  },
];

export function ImportantFacts() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="important-facts"
      aria-labelledby="important-facts-heading"
      className="relative scroll-mt-20 overflow-hidden border-y border-school-gold/25 bg-school-deep py-20 text-white lg:py-28"
    >
      {/* Campus photography backdrop with deep navy & gold gradient overlays */}
      <img
        src={campusBackdrop}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-school-deep/90 via-school-navy/82 to-school-deep/94"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-radial-[at_top_center] from-school-gold/18 via-transparent to-transparent"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-16">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mb-12 max-w-3xl text-center lg:mb-16"
        >
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-school-gold">
            At a Glance
          </p>
          <h2
            id="important-facts-heading"
            className="mt-3 font-serif text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl"
          >
            Important Facts About Us
          </h2>
          <p className="mt-4 text-base leading-relaxed text-white/75">
            Key milestones that reflect our vibrant learning community,
            dedicated faculty, and enduring commitment to educational
            excellence.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-6 sm:mx-auto sm:max-w-lg md:max-w-none md:grid-cols-3 lg:gap-8">
          {importantFacts.map((fact, index) => (
            <motion.article
              key={fact.label}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: 0.5,
                delay: shouldReduceMotion ? 0 : index * 0.1,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={shouldReduceMotion ? undefined : { y: -6 }}
              className="group relative flex flex-col items-center overflow-hidden rounded-3xl border border-white/15 bg-school-navy/75 p-7 text-center shadow-[0_20px_50px_rgba(5,11,26,0.45)] backdrop-blur-xl transition-colors duration-300 hover:border-school-gold/50 hover:bg-school-navy/88 sm:p-8 lg:p-10"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-school-gold/60 to-transparent opacity-70 transition-opacity duration-300 group-hover:opacity-100"
              />

              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-school-gold/30 bg-school-gold/15 text-school-gold shadow-[0_8px_20px_rgba(154,112,24,0.18)] transition-all duration-300 group-hover:scale-105 group-hover:bg-school-gold group-hover:text-school-navy">
                {fact.icon}
              </span>

              <p className="mt-6 bg-gradient-to-r from-school-gold-light via-school-gold-light to-school-gold bg-clip-text font-serif text-4xl font-bold tracking-tight text-transparent tabular-nums sm:text-5xl lg:text-[3.25rem] lg:leading-none">
                {fact.value}
              </p>

              <div
                aria-hidden="true"
                className="my-4 h-0.5 w-10 rounded-full bg-school-gold/45 transition-all duration-300 group-hover:w-14 group-hover:bg-school-gold"
              />

              <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-white sm:text-sm">
                {fact.label}
              </h3>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
