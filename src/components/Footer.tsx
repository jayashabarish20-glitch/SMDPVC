import { Icon } from "./Icon";

const footerNavItems = [
  { label: "Home", id: "home" },
  { label: "Our Foundation", id: "foundation" },
  { label: "Leadership", id: "leadership" },
  { label: "School Sections", id: "school-sections" },
  { label: "Infrastructure", id: "infrastructure" },
  { label: "Enquiry", id: "enquiry" },
];

const schoolLinks = [
  { label: "Nursery and Primary", href: "/nursery" },
  { label: "Primary", href: "/primary" },
  { label: "Higher Secondary", href: "/higher-secondary" },
];

export function Footer() {
  return (
    <footer className="relative w-full max-w-full overflow-hidden border-t border-white/10 bg-school-deep text-white">
      <div className="mx-auto max-w-7xl px-5 py-12 pb-24 sm:px-10 sm:py-16 lg:px-16 lg:py-20">
        <div className="grid gap-8 sm:grid-cols-2 sm:gap-12 lg:grid-cols-3">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-school-gold-light to-school-gold font-serif text-lg font-bold text-school-navy shadow-sm transition-transform duration-300 hover:scale-105">
                S
              </span>
              <div className="min-w-0">
                <p className="font-serif text-base font-bold text-white break-words">SMDPVC</p>
                <p className="text-[10px] uppercase tracking-widest text-school-gold break-words">
                  Higher Secondary School
                </p>
              </div>
            </div>
            <p className="mt-5 max-w-sm text-xs leading-relaxed text-white/55 break-words">
              School information and contact details can be added here after
              confirmation by the school.
            </p>
          </div>

          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
              Home
            </h4>
            <div className="mt-4 flex flex-col space-y-2.5">
              {footerNavItems.map((item) => (
                <a
                  key={item.id}
                  href={item.id === "home" ? "/" : `/#${item.id}`}
                  className="inline-block max-w-full text-xs font-medium text-white/60 transition-all duration-200 hover:translate-x-1 hover:text-white break-words"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>

          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-school-gold">
              School Sections
            </h4>
            <div className="mt-4 flex flex-col space-y-2.5">
              {schoolLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="group inline-flex max-w-full items-center gap-2 text-xs font-medium text-white/60 transition-all duration-200 hover:translate-x-1 hover:text-white break-words"
                >
                  <span>{link.label}</span>
                  <Icon
                    name="arrow"
                    className="h-3 w-3 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                  />
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-8 pr-16 text-xs text-white/40 sm:mt-16 sm:flex-row sm:items-center sm:gap-4 sm:pr-0">
          <p>© {new Date().getFullYear()} SMDPVC.</p>
          <a href="/" className="transition-colors hover:text-white">
            Back to Home
          </a>
        </div>
      </div>
    </footer>
  );
}
