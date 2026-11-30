import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Icon } from './Icon';
import { usePublicApi } from '../hooks/usePublicApi';
import { MediaImage } from './MediaImage';
import { mediaUrl, type MediaRef } from '../utils/mediaUrl';

interface GalleryItem {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_active: boolean;
  media_id: string | null;
  media?: MediaRef | null;
}

export function HomeImageGallery() {
  const shouldReduceMotion = useReducedMotion();
  const { data: items, loading } = usePublicApi<GalleryItem[]>('/api/public/gallery', []);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const interactionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getScrollAmount = useCallback(() => {
    if (!scrollContainerRef.current) return 360;
    const firstChild = scrollContainerRef.current.firstElementChild as HTMLElement | null;
    return firstChild ? firstChild.offsetWidth + 24 : 360;
  }, []);

  const handleNext = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = getScrollAmount();
    const maxScroll = el.scrollWidth - el.clientWidth;

    if (el.scrollLeft >= maxScroll - 10) {
      el.scrollTo({ left: 0, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    } else {
      el.scrollBy({ left: step, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    }
  }, [getScrollAmount, shouldReduceMotion]);

  const handlePrev = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = getScrollAmount();
    const maxScroll = el.scrollWidth - el.clientWidth;

    if (el.scrollLeft <= 10) {
      el.scrollTo({ left: maxScroll, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    } else {
      el.scrollBy({ left: -step, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    }
  }, [getScrollAmount, shouldReduceMotion]);

  const pauseInteraction = useCallback(() => {
    setIsInteracting(true);
    if (interactionTimeoutRef.current) {
      clearTimeout(interactionTimeoutRef.current);
    }
    interactionTimeoutRef.current = setTimeout(() => {
      setIsInteracting(false);
    }, 4000);
  }, []);

  // Auto-scroll effect
  useEffect(() => {
    if (shouldReduceMotion || isHovered || isInteracting || items.length <= 1) {
      return;
    }

    const timer = setInterval(() => {
      handleNext();
    }, 3800);

    return () => clearInterval(timer);
  }, [shouldReduceMotion, isHovered, isInteracting, items.length, handleNext]);

  useEffect(() => {
    return () => {
      if (interactionTimeoutRef.current) {
        clearTimeout(interactionTimeoutRef.current);
      }
    };
  }, []);

  if (loading) {
    return (
      <section id="image-gallery" className="scroll-mt-20 py-20 bg-white">
        <div className="mx-auto max-w-7xl px-6 lg:px-16 text-center text-school-muted">
          <p className="text-base sm:text-lg">Loading cultural fest...</p>
        </div>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section id="image-gallery" className="scroll-mt-20 py-20 bg-white">
        <div className="mx-auto max-w-7xl px-6 lg:px-16 text-center text-school-muted">
          <p className="text-base sm:text-lg">No cultural fest images available yet.</p>
        </div>
      </section>
    );
  }

  return (
    <section
      id="image-gallery"
      className="scroll-mt-20 bg-white py-24 lg:py-32 overflow-hidden border-y border-school-navy/5"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-16">
        {/* Section Header with Controls */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl"
          >
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-school-gold">
              Campus Highlights
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-tight text-school-navy sm:text-4xl lg:text-5xl">
              Cultural Fest
            </h2>
            <p className="mt-4 text-base leading-relaxed text-school-muted">
              Explore moments, activities, and vibrant campus life across our school community.
            </p>
          </motion.div>

          {/* Navigation Controls */}
          {items.length > 1 && (
            <div className="flex items-center gap-3 self-start md:self-end shrink-0">
              <button
                type="button"
                onClick={() => {
                  pauseInteraction();
                  handlePrev();
                }}
                aria-label="Previous gallery cards"
                className="h-11 w-11 rounded-full border border-school-navy/15 flex items-center justify-center text-school-navy hover:bg-school-gold hover:border-school-gold transition-colors focus:outline-none focus:ring-2 focus:ring-school-gold"
              >
                <Icon name="arrow" className="h-5 w-5 rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => {
                  pauseInteraction();
                  handleNext();
                }}
                aria-label="Next gallery cards"
                className="h-11 w-11 rounded-full border border-school-navy/15 flex items-center justify-center text-school-navy hover:bg-school-gold hover:border-school-gold transition-colors focus:outline-none focus:ring-2 focus:ring-school-gold"
              >
                <Icon name="arrow" className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>

        {/* Horizontal Scrolling Cards Container */}
        <div
          ref={scrollContainerRef}
          onTouchStart={pauseInteraction}
          onWheel={pauseInteraction}
          className="flex gap-6 overflow-x-auto pb-4 pt-2 -mx-6 px-6 sm:-mx-8 sm:px-8 lg:-mx-16 lg:px-16 scroll-smooth snap-x snap-mandatory [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item) => {
            const photoUrl = mediaUrl(item.media);
            return (
              <div
                key={item.id}
                className="w-[82vw] sm:w-[340px] md:w-[370px] lg:w-[390px] shrink-0 snap-start rounded-2xl border border-school-navy/10 bg-school-cream/30 p-5 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col group hover:border-school-gold/40"
              >
                {/* Image Card Photo */}
                <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-gradient-to-br from-school-navy/10 to-school-navy/5 mb-5 shrink-0">
                  <MediaImage
                    src={photoUrl}
                    alt={item.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallback={
                      <div className="flex items-center justify-center h-full text-school-muted">
                        <Icon name="image" className="h-12 w-12 text-school-muted/60" />
                      </div>
                    }
                  />
                </div>

                {/* Card Content */}
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-serif text-xl sm:text-2xl font-bold text-school-navy break-words group-hover:text-school-navy transition-colors">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="mt-2 text-sm sm:text-base leading-relaxed text-school-muted break-words line-clamp-3">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
