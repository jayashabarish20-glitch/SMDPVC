import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import schoolLogo from "../../smdpvc-photos/logo.jpeg";
import { navItems } from "../data";
import type { schoolBrandingByRoute } from "../homepageContent";
import type { SchoolPageConfig } from "../schoolPageData";
import { Icon, scrollToSection } from "./Icon";

type HeaderProps = {
  page?: SchoolPageConfig;
  branding: (typeof schoolBrandingByRoute)[keyof typeof schoolBrandingByRoute];
};

export function Header({ page, branding }: HeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeItem, setActiveItem] = useState(page?.sections[0]?.id ?? "home");
  const shouldReduceMotion = useReducedMotion();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationRef = useRef<HTMLDivElement>(null);
  const firstMenuLinkRef = useRef<HTMLAnchorElement>(null);
  const items = useMemo(
    () =>
      page
        ? page.sections.map((section) => ({
            id: section.id,
            label: section.title,
            href: `#${section.id}`,
          }))
        : navItems.map((item) => ({
            ...item,
            href: item.id === "home" ? "/" : `#${item.id}`,
          })),
    [page],
  );

  useEffect(() => {
    setActiveItem(items[0]?.id ?? "home");

    const handleScroll = () => {
      setScrolled(window.scrollY > 30);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const active = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (active) setActiveItem(active.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 },
    );

    items.forEach((item) => {
      const section = document.getElementById(item.id);
      if (section) observer.observe(section);
    });
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", handleScroll);
    };
  }, [items]);

  useEffect(() => {
    if (!menuOpen || !window.matchMedia("(max-width: 1023px)").matches) return;

    // Push state so mobile back button/gesture triggers an animated menu close
    window.history.pushState({ mobileMenu: true }, "");

    const handlePopState = () => {
      setMenuOpen(false);
    };

    window.addEventListener("popstate", handlePopState);

    const previousOverflow = document.body.style.overflow;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const focusableElements = () =>
      Array.from(
        mobileNavigationRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);

    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() =>
      firstMenuLinkRef.current?.focus(),
    );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("popstate", handlePopState);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected && previousFocus !== document.body) {
        previousFocus.focus();
      } else {
        menuButtonRef.current?.focus();
      }
    };
  }, [menuOpen]);

  const closeMenu = () => {
    if (window.history.state?.mobileMenu) {
      window.history.back();
    }
    setMenuOpen(false);
  };

  const handleDesktopNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    id: string,
  ) => {
    if (!href.startsWith("#")) return;
    event.preventDefault();
    const targetId = href.slice(1) || id;
    if (window.location.hash !== `#${targetId}`) {
      window.history.replaceState(null, "", `#${targetId}`);
    }
    scrollToSection(targetId);
  };

  const handleMobileNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    id: string
  ) => {
    setMenuOpen(false);

    if (href.startsWith("#")) {
      event.preventDefault();
      const targetId = href.slice(1) || id;
      if (
        window.history.state?.mobileMenu ||
        window.location.hash !== "#" + targetId
      ) {
        window.history.replaceState(null, "", "#" + targetId);
      }
      setTimeout(() => {
        scrollToSection(targetId);
      }, 50);
    }
  };

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 w-full pointer-events-none transition-all duration-300">
        {!page ? (
          /* Home Page Navbar (Unchanged: 120px fixed desktop height, single-row layout) */
          <div
            style={
              menuOpen
                ? {
                    backgroundColor: "var(--color-school-navy)",
                    transitionDuration: "0ms",
                  }
                : undefined
            }
            className={`school-navbar-fullwidth pointer-events-auto flex w-full flex-col justify-between border-b transition-all duration-500 ease-out ${
              menuOpen
                ? "border-school-gold/30 bg-school-navy text-white shadow-2xl"
                : scrolled
                ? "border-school-navy/10 bg-white/95 text-school-navy shadow-[0_4px_24px_rgba(11,23,54,0.08)] backdrop-blur-xl"
                : "border-white/15 bg-school-navy/70 text-white shadow-lg backdrop-blur-md"
            }`}
          >
            <div className="flex h-[100px] sm:h-[120px] w-full items-center justify-between px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-16 gap-3 sm:gap-6">
              {/* Left: School Logo & School Branding */}
              <a
                href="/"
                className="group flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5 md:gap-4 lg:flex-initial"
                aria-label={`${branding.fullName} home`}
                onClick={() => setMenuOpen(false)}
              >
                <img
                  src={schoolLogo}
                  alt={`${branding.fullName} logo`}
                  className="h-14 w-14 sm:h-18 sm:w-18 md:h-20 md:w-20 shrink-0 rounded-full object-contain shadow-md transition-transform duration-300 group-hover:scale-105"
                />
                <div className="flex flex-col justify-center leading-tight text-left min-w-0">
                  <span
                    className={`block truncate text-base font-bold tracking-tight sm:text-lg md:text-xl lg:text-2xl ${
                      scrolled && !menuOpen ? "text-school-navy" : "text-white"
                    }`}
                  >
                    {branding.wordmark}
                  </span>
                  <span
                    aria-label={branding.fullName}
                    className="block truncate text-xs font-semibold uppercase tracking-[0.08em] text-school-gold sm:text-sm"
                  >
                    {branding.subtitle}
                  </span>
                </div>
              </a>

              {/* Center: Navigation Links */}
              <nav
                className="hidden lg:flex min-w-0 items-center justify-center gap-1 xl:gap-2 2xl:gap-3"
                aria-label="Main navigation"
              >
                {items.map((item) => {
                  const isActive = activeItem === item.id;
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      aria-current={isActive ? "location" : undefined}
                      onClick={(e) => handleDesktopNavClick(e, item.href, item.id)}
                      className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold leading-normal transition-all duration-200 xl:px-3.5 xl:py-2 xl:text-[13.5px] 2xl:px-4.5 2xl:text-sm ${
                        scrolled
                          ? isActive
                            ? "bg-school-navy/10 font-bold text-school-navy"
                            : "text-school-muted hover:bg-black/5 hover:text-school-navy"
                          : isActive
                            ? "bg-white/20 font-bold text-white"
                            : "text-white/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>

              {/* Right: Action Buttons */}
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <motion.button
                  ref={menuButtonRef}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full transition-colors lg:hidden ${
                    scrolled && !menuOpen ? "text-school-navy hover:bg-black/5" : "text-white hover:bg-white/10"
                  }`}
                  aria-label={menuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={menuOpen}
                  aria-controls={menuOpen ? "mobile-navigation" : undefined}
                  onClick={() => setMenuOpen(!menuOpen)}
                >
                  <span
                    aria-hidden="true"
                    className={`school-menu-icon ${menuOpen ? "is-open" : ""}`}
                  >
                    <Icon name="menu" className="school-menu-icon-open h-5 w-5" />
                    <Icon name="close" className="school-menu-icon-close h-5 w-5" />
                  </span>
                </motion.button>
              </div>
            </div>
          </div>
        ) : (
          /* School Section Navbar (Nursery, Primary, Higher Secondary: Scoped 2-row layout with zero overlap) */
          <div
            style={
              menuOpen
                ? {
                    backgroundColor: "var(--color-school-navy)",
                    transitionDuration: "0ms",
                  }
                : undefined
            }
            className={`school-navbar-fullwidth school-navbar-section pointer-events-auto flex w-full flex-col border-b transition-all duration-300 ease-out ${
              menuOpen
                ? "border-school-gold/30 bg-school-navy text-white shadow-2xl"
                : scrolled
                ? "border-school-navy/10 bg-white/95 text-school-navy shadow-[0_4px_24px_rgba(11,23,54,0.08)] backdrop-blur-xl"
                : "border-white/15 bg-school-navy/85 text-white shadow-lg backdrop-blur-md"
            }`}
          >
            {/* Row 1: School Branding (Logo, Wordmark, Subtitle) & Back to Home Action */}
            <div className="flex h-16 sm:h-[72px] lg:h-[76px] w-full items-center justify-between px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-16 gap-3 sm:gap-6">
              {/* Left: School Logo & School Branding */}
              <a
                href="/"
                className="group flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5 md:gap-4 lg:flex-initial"
                aria-label={`${branding.fullName} home`}
                onClick={() => setMenuOpen(false)}
              >
                <img
                  src={schoolLogo}
                  alt={`${branding.fullName} logo`}
                  className="h-11 w-11 sm:h-13 sm:w-13 md:h-14 md:w-14 shrink-0 rounded-full object-contain shadow-md transition-transform duration-300 group-hover:scale-105"
                />
                <div className="flex flex-col justify-center leading-tight text-left min-w-0">
                  <span
                    className={`block truncate text-base font-bold tracking-tight sm:text-lg md:text-xl ${
                      scrolled && !menuOpen ? "text-school-navy" : "text-white"
                    }`}
                  >
                    {branding.wordmark}
                  </span>
                  <span
                    aria-label={branding.fullName}
                    className="block truncate text-xs font-semibold uppercase tracking-[0.08em] text-school-gold sm:text-sm"
                  >
                    {branding.subtitle}
                  </span>
                </div>
              </a>

              {/* Right: Back to Home + Mobile Menu Button */}
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
                {/* Desktop/Tablet: Full Pill Button */}
                <motion.a
                  href="/"
                  whileHover={shouldReduceMotion ? undefined : { scale: 1.04 }}
                  whileTap={{ scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className={`hidden sm:inline-flex items-center rounded-full px-3.5 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-bold leading-tight transition-colors shadow-sm ${
                    scrolled && !menuOpen
                      ? "bg-school-navy text-white hover:bg-school-navy-light"
                      : "bg-school-gold text-school-navy hover:bg-school-gold-light"
                  }`}
                >
                  <Icon name="arrow" className="mr-1.5 h-3.5 w-3.5 rotate-180" />
                  Back to Home
                </motion.a>

                {/* Mobile: Compact Icon Button */}
                <motion.a
                  href="/"
                  aria-label="Back to Home"
                  whileTap={{ scale: 0.92 }}
                  className={`sm:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors shadow-sm ${
                    scrolled && !menuOpen
                      ? "bg-school-navy text-white"
                      : "bg-school-gold text-school-navy"
                  }`}
                >
                  <Icon name="arrow" className="h-4 w-4 rotate-180" />
                </motion.a>

                {/* Mobile Hamburger Menu Button (< lg) */}
                <motion.button
                  ref={menuButtonRef}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full transition-colors lg:hidden ${
                    scrolled && !menuOpen ? "text-school-navy hover:bg-black/5" : "text-white hover:bg-white/10"
                  }`}
                  aria-label={menuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={menuOpen}
                  aria-controls={menuOpen ? "mobile-navigation" : undefined}
                  onClick={() => setMenuOpen(!menuOpen)}
                >
                  <span
                    aria-hidden="true"
                    className={`school-menu-icon ${menuOpen ? "is-open" : ""}`}
                  >
                    <Icon name="menu" className="school-menu-icon-open h-5 w-5" />
                    <Icon name="close" className="school-menu-icon-close h-5 w-5" />
                  </span>
                </motion.button>
              </div>
            </div>

            {/* Row 2: Dedicated Navigation Links for Desktop (hidden lg:flex) */}
            <div
              className={`hidden lg:flex w-full items-center justify-center border-t px-4 py-2 sm:px-6 lg:px-8 xl:px-12 transition-colors ${
                scrolled
                  ? "border-school-navy/10 bg-slate-50/70"
                  : "border-white/10 bg-black/15"
              }`}
            >
              <nav
                className="flex flex-wrap items-center justify-center gap-1.5 xl:gap-2.5 2xl:gap-3 max-w-7xl mx-auto"
                aria-label={`${page.title} section navigation`}
              >
                {items.map((item) => {
                  const isActive = activeItem === item.id;
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      aria-current={isActive ? "location" : undefined}
                      onClick={(e) => handleDesktopNavClick(e, item.href, item.id)}
                      className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs xl:text-[13px] 2xl:text-sm font-semibold leading-normal transition-all duration-200 ${
                        scrolled
                          ? isActive
                            ? "bg-school-navy text-white shadow-sm font-bold"
                            : "text-school-muted hover:bg-school-navy/5 hover:text-school-navy"
                          : isActive
                            ? "bg-school-gold text-school-navy shadow-sm font-bold"
                            : "text-white/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            </div>
          </div>
        )}
      </header>

      {/* Mobile navigation overlay + panel */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="mobile-menu-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: shouldReduceMotion ? 0.15 : 0.45,
              delay: shouldReduceMotion ? 0 : 0.35, // Let items reverse stagger out first before overlay fades
              ease: "easeInOut",
            }}
            className="fixed inset-0 z-40 flex items-start justify-center bg-[rgba(5,11,26,0.76)] px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-[calc(env(safe-area-inset-top)+5.5rem)] backdrop-blur-md lg:hidden"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeMenu();
            }}
          >
            {/* Panel slides down on open, slides up on close */}
            <motion.div
              ref={mobileNavigationRef}
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-navigation-title"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -32 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -24 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0.18 }
                  : {
                      duration: 0.42,
                      ease: [0.22, 1, 0.36, 1],           // smooth ease-out on open
                    }
              }
              style={{ originY: 0 }}
              className="flex max-h-full w-full max-w-xl flex-col overflow-y-auto rounded-[1.75rem] border border-school-gold/20 bg-school-deep/95 p-5 text-white shadow-2xl backdrop-blur-2xl sm:p-8"
            >
              {/* Branding header — fades in slightly after panel */}
              <motion.div
                className="mb-5 border-b border-white/10 pb-5"
                initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -4, transition: { duration: 0.18 } }}
                transition={{
                  duration: 0.4,
                  delay: shouldReduceMotion ? 0 : 1.0,
                  ease: "easeOut",
                }}
              >
                <div className="flex items-center gap-3 mb-3">
                  <img
                    src={schoolLogo}
                    alt={`${branding.fullName} logo`}
                    className="h-14 w-14 rounded-full object-contain shadow-md"
                  />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-school-gold sm:text-sm">
                      {branding.wordmark}
                    </p>
                    <p className="text-xs font-medium text-white/75">{branding.subtitle}</p>
                  </div>
                </div>
                <h2
                  id="mobile-navigation-title"
                  className="mt-1 font-serif text-2xl font-semibold leading-snug text-white sm:text-3xl"
                >
                  {branding.fullName}
                </h2>
              </motion.div>

              {/* Nav links — staggered slide-in from left on open, reverse stagger on close */}
              <nav aria-label="Mobile navigation" className="flex flex-col">
                {items.map((item, index) => (
                  <motion.a
                    key={item.id}
                    ref={index === 0 ? firstMenuLinkRef : undefined}
                    href={item.href}
                    aria-current={activeItem === item.id ? "location" : undefined}
                    onClick={(e) => handleMobileNavClick(e, item.href, item.id)}
                    custom={index}
                    initial={shouldReduceMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            x: -12,
                            transition: {
                              // Reverse stagger: last item exits first
                              delay: (items.length - 1 - index) * 0.05,
                              duration: 0.2,
                              ease: "easeIn",
                            },
                          }
                    }
                    transition={
                      shouldReduceMotion
                        ? { duration: 0.15 }
                        : {
                            delay: shouldReduceMotion ? 0 : 1.08 + index * 0.065,
                            duration: 0.35,
                            ease: [0.25, 1, 0.5, 1],
                          }
                    }
                    whileTap={{ scale: 0.98 }}
                    className={`group flex min-h-14 items-center justify-between gap-4 border-b border-white/10 py-3 text-left text-[17px] font-semibold leading-snug tracking-normal transition-colors hover:text-school-gold-light sm:text-lg ${
                      activeItem === item.id ? "text-school-gold-light" : "text-white/90"
                    }`}
                  >
                    <span>{item.label}</span>
                    <Icon
                      name="arrow"
                      className="h-4 w-4 shrink-0 opacity-50 transition-transform group-hover:translate-x-1 group-hover:opacity-100"
                    />
                  </motion.a>
                ))}
              </nav>

              {/* CTA button (School section pages only) */}
              {page && (
                <motion.a
                  href="/"
                  onClick={(e) => handleMobileNavClick(e, "/", "home")}
                  initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 6, transition: { duration: 0.16, ease: "easeIn" } }
                  }
                  transition={
                    shouldReduceMotion
                      ? { duration: 0.15 }
                      : {
                          delay: shouldReduceMotion ? 0 : 1.08 + items.length * 0.065,
                          duration: 0.35,
                          ease: [0.25, 1, 0.5, 1],
                        }
                  }
                  whileTap={{ scale: 0.98 }}
                  className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-school-gold px-6 py-3 text-base font-bold leading-tight text-school-navy shadow-lg transition-colors hover:bg-school-gold-light"
                >
                  Back to Home
                  <Icon name="arrow" className="h-4 w-4" />
                </motion.a>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
