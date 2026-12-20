import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { schoolBrandingByRoute } from "./homepageContent";
import { schoolPages } from "./schoolPageData";
import { About } from "./components/About";
import { Contact } from "./components/Contact";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Icon, scrollToSection } from "./components/Icon";
import { ImportantFacts } from "./components/ImportantFacts";
import { Infrastructure } from "./components/Infrastructure";
import { Leadership } from "./components/Leadership";
import { MembersSection } from "./components/MembersSection";
import { SchoolPage } from "./components/SchoolPage";
import { SchoolLandDonors } from "./components/SchoolLandDonors";
import { SchoolSections } from "./components/SchoolSections";
import { SocietyMembersSection } from "./components/SocietyMembersSection";
import { HomeImageGallery } from "./components/HomeImageGallery";
import { AdminPanel } from "./pages/AdminPanel";
import { AdminLogin } from "./pages/AdminLogin";
import { useAuth } from "./hooks/useAuth";
import { ChatbotWidget } from "./components/chatbot/ChatbotWidget";

function currentPath() {
  const path = window.location.pathname.replace(/\/+$/, "");
  return path || "/";
}

export function App() {
  const [path, setPath] = useState(currentPath);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const shouldReduceMotion = useReducedMotion();
  const { isAuthenticated, isLoading } = useAuth();
  const prevPathRef = useRef(currentPath());
  const pendingScrollIdRef = useRef<string | null>(
    typeof window !== "undefined" && window.location.hash
      ? decodeURIComponent(window.location.hash.slice(1))
      : null,
  );

  const isAdminPath = path === "/admin/photos";
  const isAdminLoginPath = path === "/admin/login";
  const isAnyAdminPath = isAdminPath || isAdminLoginPath;
  const page = schoolPages[path.slice(1)];

  useEffect(() => {
    const handleNavigation = () => {
      const nextPath = currentPath();
      const pathChanged = nextPath !== prevPathRef.current;
      prevPathRef.current = nextPath;
      setPath(nextPath);

      if (window.location.hash) {
        const targetId = decodeURIComponent(window.location.hash.slice(1));
        if (pathChanged) {
          pendingScrollIdRef.current = targetId;
        } else {
          pendingScrollIdRef.current = null;
          scrollToSection(targetId);
        }
      } else if (pathChanged) {
        pendingScrollIdRef.current = null;
        window.scrollTo(0, 0);
      }
    };
    const handleScroll = () => setShowScrollTop(window.scrollY > 600);
    const handleRouteClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download")) return;

      const destination = new URL(link.href);
      const destinationPath = destination.pathname.replace(/\/+$/, "") || "/";
      const isAdminRoute = destinationPath.startsWith("/admin");
      const isValidRoute = isAdminRoute || destinationPath in schoolBrandingByRoute;

      if (destination.origin !== window.location.origin || !isValidRoute) {
        return;
      }

      if (destinationPath === currentPath() && destination.hash) {
        if (destination.hash === "#main-content") {
          return;
        }
        event.preventDefault();
        const targetId = decodeURIComponent(destination.hash.slice(1));
        if (window.location.hash !== destination.hash) {
          window.history.replaceState(null, "", destination.hash);
        }
        scrollToSection(targetId);
        return;
      }

      event.preventDefault();
      const targetId = destination.hash
        ? decodeURIComponent(destination.hash.slice(1))
        : null;
      pendingScrollIdRef.current = targetId;

      if (window.history.state?.mobileMenu) {
        window.history.replaceState({}, "", destination.href);
      } else {
        window.history.pushState({}, "", destination.href);
      }
      prevPathRef.current = destinationPath;
      setPath(destinationPath);
      setShowScrollTop(false);
      if (!targetId) {
        window.scrollTo(0, 0);
      }
    };

    window.addEventListener("popstate", handleNavigation);
    window.addEventListener("scroll", handleScroll, { passive: true });
    document.addEventListener("click", handleRouteClick);
    return () => {
      window.removeEventListener("popstate", handleNavigation);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("click", handleRouteClick);
    };
  }, []);

  useEffect(() => {
    const targetId = pendingScrollIdRef.current;
    if (!targetId || isAnyAdminPath) return;

    let cancelled = false;
    let rafId = 0;
    let settleTimer: number | undefined;
    const start = performance.now();

    const stopOnUserScroll = () => {
      cancelled = true;
      pendingScrollIdRef.current = null;
      if (settleTimer) window.clearTimeout(settleTimer);
    };

    window.addEventListener("wheel", stopOnUserScroll, {
      passive: true,
      once: true,
    });
    window.addEventListener("touchstart", stopOnUserScroll, {
      passive: true,
      once: true,
    });

    const tryScroll = () => {
      if (cancelled) return;
      const target = document.getElementById(targetId);
      if (target) {
        scrollToSection(targetId);
        pendingScrollIdRef.current = null;
        settleTimer = window.setTimeout(() => {
          if (cancelled) return;
          const el = document.getElementById(targetId);
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const scrollMt =
            parseFloat(window.getComputedStyle(el).scrollMarginTop) || 0;
          if (Math.abs(rect.top - scrollMt) > 40) {
            scrollToSection(targetId);
          }
        }, 650);
        return;
      }
      if (performance.now() - start < 2000) {
        rafId = window.requestAnimationFrame(tryScroll);
      } else {
        pendingScrollIdRef.current = null;
      }
    };

    rafId = window.requestAnimationFrame(tryScroll);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (settleTimer) window.clearTimeout(settleTimer);
      window.removeEventListener("wheel", stopOnUserScroll);
      window.removeEventListener("touchstart", stopOnUserScroll);
    };
  }, [path, isAnyAdminPath]);

  const branding =
    schoolBrandingByRoute[path as keyof typeof schoolBrandingByRoute] ??
    schoolBrandingByRoute["/"];

  // Handle admin routes
  if (isAnyAdminPath) {
    // Show login page
    if (isAdminLoginPath) {
      return <AdminLogin />;
    }

    // Protect admin photos route
    if (isAdminPath) {
      // Still loading auth status
      if (isLoading) {
        return (
          <div className="min-h-screen bg-school-cream flex items-center justify-center">
            <div className="flex flex-col items-center gap-4">
              <div className="h-8 w-8 border-4 border-school-gold/30 border-t-school-gold rounded-full animate-spin" />
              <p className="text-school-muted">Loading...</p>
            </div>
          </div>
        );
      }

      // Not authenticated, redirect to login
      if (!isAuthenticated) {
        window.history.pushState({}, "", "/admin/login");
        window.dispatchEvent(new PopStateEvent("popstate"));
        return (
          <div className="min-h-screen bg-school-cream flex items-center justify-center">
            <p className="text-school-muted">Redirecting to login...</p>
          </div>
        );
      }

      // Authenticated, show admin panel
      return <AdminPanel />;
    }
  }

  return (
    <div className="min-h-screen bg-school-cream text-school-navy selection:bg-school-gold/25 selection:text-school-navy">
      <a href="#main-content" className="school-skip-link">
        Skip to main content
      </a>
      <Header page={page} branding={branding} />
      <AnimatePresence mode="wait">
        <motion.div
          key={path}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        >
          {page ? (
            <SchoolPage page={page} />
          ) : (
            <main id="main-content">
              <Hero />
              <SchoolSections />
              <HomeImageGallery />
              <About />
              <SchoolLandDonors />
              <Leadership />
              <SocietyMembersSection />
              <MembersSection />
              <ImportantFacts />
              <Infrastructure />
              <Contact />
            </main>
          )}
        </motion.div>
      </AnimatePresence>
      <Footer />
      <ChatbotWidget />
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            whileHover={shouldReduceMotion ? undefined : { scale: 1.1 }}
            whileTap={{ scale: 0.92 }}
            type="button"
            aria-label="Scroll to top"
            onClick={() =>
              scrollToSection(page?.sections[0]?.id ?? "home")
            }
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-40 flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-school-navy text-school-gold shadow-2xl backdrop-blur-xl transition-colors hover:bg-school-navy-light"
          >
            <Icon name="up" className="h-5 w-5" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
