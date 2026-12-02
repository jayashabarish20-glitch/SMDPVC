import { useCallback, useEffect, useRef } from 'react';
import type { ChatLanguage } from '../../services/chatApi';
import { Icon } from '../Icon';
import { ChatInput } from './ChatInput';
import { ChatMessage, type ChatMessageData } from './ChatMessage';
import { LanguageSelector } from './LanguageSelector';
import { stringsFor } from './chatStrings';

interface ChatWindowProps {
  messages: ChatMessageData[];
  loading: boolean;
  language: ChatLanguage;
  onLanguageChange: (language: ChatLanguage) => void;
  onSend: (text: string) => void;
  onClear: () => void;
  onClose: () => void;
  viewportHeight?: number;
}

export function ChatWindow({
  messages,
  loading,
  language,
  onLanguageChange,
  onSend,
  onClear,
  onClose,
  viewportHeight,
}: ChatWindowProps) {
  const t = stringsFor(language);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // On phone-width screens the chat covers the page, so close it after a source link is
  // tapped; the visitor then sees the section. The conversation is kept (state lives in the widget).
  const handleSourceClick = useCallback(() => {
    if (window.matchMedia('(max-width: 639px)').matches) onClose();
  }, [onClose]);

  const scrollToBottom = useCallback(() => {
    if (!listRef.current) return;
    listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (window.matchMedia('(min-width: 640px)').matches) {
      inputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, viewportHeight, scrollToBottom]);

  return (
    <div
      role="dialog"
      aria-label={t.title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="flex h-full w-full min-h-0 flex-col overflow-hidden rounded-2xl border border-school-navy/10 bg-school-cream shadow-2xl sm:h-[min(36rem,calc(100dvh-14.5rem))] sm:w-96"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 bg-school-navy px-3 py-2.5 sm:gap-2 sm:px-4 sm:py-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-serif text-[15px] font-bold leading-tight text-white sm:gap-2 sm:text-lg">
            <Icon name="sparkles" className="h-4 w-4 shrink-0 text-school-gold" />
            <span className="truncate">{t.title}</span>
          </p>
          <p className="truncate text-[10px] text-white/65 sm:text-[11px]">{t.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <LanguageSelector value={language} onChange={onLanguageChange} label={t.languageLabel} />
          <button
            type="button"
            onClick={onClear}
            aria-label={t.clear}
            title={t.clear}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Icon name="trash" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-3 py-3 sm:space-y-3 sm:py-4" aria-live="polite">
        <ChatMessage message={{ id: 'welcome', role: 'assistant', text: t.welcome }} sourcesLabel={t.sources} />

        {messages.length === 0 && (
          <div className="max-h-56 overflow-y-auto overscroll-contain pr-0.5 sm:max-h-none sm:overflow-visible">
            <div className="flex flex-wrap gap-1.5 pt-0.5 sm:gap-2 sm:pt-1">
              {t.suggestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => onSend(question)}
                  disabled={loading}
                  className="max-w-full rounded-xl border border-school-gold/40 bg-white px-2.5 py-1.5 text-left text-[11px] font-semibold leading-snug text-school-navy transition-colors hover:bg-school-gold/15 disabled:opacity-50 sm:rounded-full sm:px-3 sm:text-xs"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) =>
          message.streaming && !message.text ? null : (
            <ChatMessage key={message.id} message={message} sourcesLabel={t.sources} onSourceClick={handleSourceClick} />
          ),
        )}

        {loading && !messages.some((m) => m.streaming && m.text) && (
          <div className="flex justify-start" role="status">
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-school-navy/10 bg-white px-4 py-2.5 text-sm text-school-muted">
              <span className="flex gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-school-gold [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-school-gold [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-school-gold" />
              </span>
              {t.thinking}
            </div>
          </div>
        )}
      </div>

      <ChatInput
        onSend={onSend}
        disabled={loading}
        placeholder={t.placeholder}
        sendLabel={t.send}
        inputRef={inputRef}
        onFocus={scrollToBottom}
      />
    </div>
  );
}
