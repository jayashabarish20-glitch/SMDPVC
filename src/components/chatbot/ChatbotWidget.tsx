import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChatStreamError, streamChatMessage, type ChatLanguage, type ChatSource } from '../../services/chatApi';
import { Icon } from '../Icon';
import type { ChatMessageData } from './ChatMessage';
import { ChatWindow } from './ChatWindow';
import { stringsFor } from './chatStrings';

/** Only same-site page paths are rendered as source links. */
function safeSources(sources: ChatSource[] | undefined): ChatSource[] {
  return (sources ?? []).filter((s) => typeof s.url === 'string' && s.url.startsWith('/') && !s.url.startsWith('//'));
}

/**
 * Floating public chatbot. Conversation lives only in component memory
 * (no localStorage); "Clear" also drops the server session id.
 * Answers stream in progressively; updates are batched to one render per frame.
 */
export function ChatbotWidget() {
  const shouldReduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<ChatLanguage>('auto');
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [loading, setLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  );
  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    offsetTop: number;
    keyboardOpen: boolean;
  } | null>(null);
  const sessionId = useRef<string | null>(null);
  const counter = useRef(0);
  const inFlight = useRef(false); // synchronous guard against double submits
  const abortRef = useRef<AbortController | null>(null);
  const frame = useRef<number | null>(null);
  const t = stringsFor(language);

  const nextId = () => `m${++counter.current}`;

  const patchMessage = useCallback((id: string, patch: Partial<ChatMessageData>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const syncBreakpoint = () => setIsMobile(mq.matches);
    syncBreakpoint();
    mq.addEventListener('change', syncBreakpoint);
    return () => mq.removeEventListener('change', syncBreakpoint);
  }, []);

  // Track visualViewport on mobile so the chat stays above the software keyboard
  useEffect(() => {
    if (!open || !isMobile) {
      setMobileViewport(null);
      return;
    }

    const updateViewport = () => {
      const vv = window.visualViewport;
      const height = vv ? vv.height : window.innerHeight;
      const offsetTop = vv ? vv.offsetTop : 0;
      const keyboardOpen = window.innerHeight - height > 80 || height < 560;
      setMobileViewport({ height, offsetTop, keyboardOpen });
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, [open, isMobile]);

  const send = useCallback(
    async (text: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const controller = new AbortController();
      abortRef.current = controller;
      const replyId = nextId();
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: 'user', text },
        { id: replyId, role: 'assistant', text: '', streaming: true },
      ]);
      setLoading(true);

      let latest = '';
      const flush = () => {
        frame.current = null;
        patchMessage(replyId, { text: latest });
      };
      const scheduleText = (full: string) => {
        latest = full;
        if (frame.current === null) frame.current = requestAnimationFrame(flush);
      };

      try {
        const result = await streamChatMessage(
          text,
          language,
          sessionId.current,
          {
            onMeta: (meta) => {
              sessionId.current = meta.session_id;
            },
            onText: scheduleText,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
        patchMessage(replyId, { text: result.reply, sources: safeSources(result.sources), streaming: false });
      } catch (error) {
        if (controller.signal.aborted) return; // cleared or unmounted: nothing to show
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
        const partial = error instanceof ChatStreamError ? error.partialText.trim() : '';
        const detail = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
        setMessages((prev) => {
          const rest = prev.filter((m) => m.id !== replyId);
          const kept: ChatMessageData[] = partial
            ? [{ id: replyId, role: 'assistant', text: partial, streaming: false }]
            : [];
          return [...rest, ...kept, { id: nextId(), role: 'assistant', isError: true, text: detail }];
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          inFlight.current = false;
          setLoading(false);
        }
      }
    },
    [language, patchMessage],
  );

  const clear = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlight.current = false;
    setLoading(false);
    setMessages([]);
    sessionId.current = null;
  }, []);

  const close = useCallback(() => setOpen(false), []);

  const mobilePanelStyle: CSSProperties | undefined =
    isMobile && mobileViewport
      ? mobileViewport.keyboardOpen
        ? {
            top: `${Math.round(mobileViewport.offsetTop + 8)}px`,
            bottom: 'auto',
            height: `${Math.max(220, Math.round(mobileViewport.height - 16))}px`,
            transformOrigin: 'bottom center',
          }
        : {
            bottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)',
            height: `min(34rem, ${Math.max(280, Math.round(mobileViewport.height - 88))}px)`,
            transformOrigin: 'bottom center',
          }
      : { transformOrigin: 'bottom right' };

  return (
    <>
      <AnimatePresence>
        {open && isMobile && (
          <motion.div
            key="chatbot-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            aria-hidden="true"
            onClick={close}
            className="fixed inset-0 z-50 bg-school-deep/40 backdrop-blur-[1px] sm:hidden"
          />
        )}
      </AnimatePresence>

      <div
        className={`fixed right-[calc(env(safe-area-inset-right)+1rem)] bottom-[calc(env(safe-area-inset-bottom)+5rem)] flex flex-col items-end gap-3 ${
          open && isMobile ? 'z-50' : 'z-40'
        }`}
      >
        <AnimatePresence>
          {open && (
            <motion.div
              key="chatbot-panel"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              style={mobilePanelStyle}
              className="fixed inset-x-3 z-50 flex flex-col sm:static sm:inset-auto sm:z-auto"
            >
              <ChatWindow
                messages={messages}
                loading={loading}
                language={language}
                onLanguageChange={setLanguage}
                onSend={send}
                onClear={clear}
                onClose={close}
                viewportHeight={mobileViewport?.height}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? t.close : t.open}
          className={`h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-school-gold text-school-navy shadow-2xl transition-transform hover:scale-105 hover:bg-school-gold-hover focus:outline-none focus:ring-4 focus:ring-school-gold/30 ${
            open ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <Icon name={open ? 'close' : 'sparkles'} className="h-6 w-6" />
        </button>
      </div>
    </>
  );
}
