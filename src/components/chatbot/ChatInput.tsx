import { useState, type FormEvent, type RefObject } from 'react';
import { Icon } from '../Icon';

export const MAX_MESSAGE_CHARS = 1000;

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled: boolean;
  placeholder: string;
  sendLabel: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onFocus?: () => void;
}

export function ChatInput({ onSend, disabled, placeholder, sendLabel, inputRef, onFocus }: ChatInputProps) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
  };

  return (
    <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t border-school-navy/10 bg-white p-2.5 sm:p-3">
      <div className="min-w-0 flex-1">
        <textarea
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, MAX_MESSAGE_CHARS))}
          onFocus={onFocus}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) submit(e);
          }}
          rows={1}
          maxLength={MAX_MESSAGE_CHARS}
          placeholder={placeholder}
          aria-label={placeholder}
          className="block max-h-28 min-h-11 w-full resize-none rounded-xl border border-school-navy/15 bg-school-cream px-3 py-2.5 text-base leading-5 text-school-navy placeholder:text-school-muted/70 focus:border-school-gold focus:outline-none focus:ring-2 focus:ring-school-gold/25 focus-visible:outline-none sm:text-sm"
        />
        {value.length > MAX_MESSAGE_CHARS * 0.8 && (
          <p className="mt-1 text-right text-[11px] text-school-muted">
            {value.length}/{MAX_MESSAGE_CHARS}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={disabled || !trimmed}
        aria-label={sendLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-school-gold text-school-navy transition-colors hover:bg-school-gold-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Icon name="arrow" className="h-5 w-5" />
      </button>
    </form>
  );
}
