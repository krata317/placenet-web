import { useEffect, useId, useRef, useState } from 'react';
import { Check, MapPin, Search } from 'lucide-react';
import { Input } from '@/components/ui/form';
import { cn } from '@/lib/utils';

export interface PickerOption {
  /** Stable key: an AISHE code for the directory, an institute id for students. */
  key: string;
  name: string;
  meta: string;
  disabled?: boolean;
  /** Shown instead of being selectable, e.g. "already on Placenet". */
  note?: string;
}

/**
 * A searchable single-select. It exists because the institute directory has
 * tens of thousands of entries: a native select would be unusable and would
 * ship the whole dataset to the browser.
 */
export const InstitutePicker = ({
  options,
  selected,
  onSelect,
  onQueryChange,
  isLoading,
  placeholder = 'Start typing your institute’s name',
  emptyLabel = 'No institute matches that name',
  error,
  id: providedId,
}: {
  options: PickerOption[];
  selected: PickerOption | null;
  onSelect: (option: PickerOption) => void;
  onQueryChange: (query: string) => void;
  isLoading?: boolean;
  placeholder?: string;
  emptyLabel?: string;
  error?: string;
  id?: string;
}) => {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const [query, setQuery] = useState(selected?.name ?? '');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(selected?.name ?? '');
  }, [selected?.key, selected?.name]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const showList = open && query.trim().length >= 2;

  return (
    <div className="space-y-1.5" ref={containerRef}>
      <label htmlFor={id} className="text-[13px] font-medium text-foreground">
        Institute
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          value={query}
          autoComplete="off"
          placeholder={placeholder}
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          role="combobox"
          className="pl-9"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            onQueryChange(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        />
      </div>

      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}

      {showList ? (
        <div
          id={`${id}-list`}
          role="listbox"
          className="max-h-64 overflow-y-auto rounded-xl border border-border bg-card shadow-lift"
        >
          {isLoading ? (
            <p className="px-4 py-4 text-[13px] text-muted-foreground">Searching…</p>
          ) : options.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted-foreground">{emptyLabel}</p>
          ) : (
            options.map((option) => {
              const isSelected = selected?.key === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={option.disabled}
                  onClick={() => {
                    onSelect(option);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-start gap-3 border-b border-border/60 px-4 py-2.5 text-left transition-colors last:border-b-0',
                    option.disabled ? 'cursor-not-allowed opacity-55' : 'hover:bg-muted/40',
                    isSelected ? 'bg-accent/50' : '',
                  )}
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-foreground">{option.name}</span>
                    <span className="block text-[12px] text-muted-foreground">
                      {option.meta}
                      {option.note ? ` · ${option.note}` : ''}
                    </span>
                  </span>
                  {isSelected ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={3} /> : null}
                </button>
              );
            })
          )}
        </div>
      ) : null}

      {selected ? (
        <p className="text-[12px] text-muted-foreground">
          Selected: <span className="font-medium text-foreground">{selected.name}</span> · {selected.meta}
        </p>
      ) : null}
    </div>
  );
};
