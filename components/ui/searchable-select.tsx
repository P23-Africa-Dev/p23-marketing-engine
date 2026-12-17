"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useId,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, Check } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type SearchableSelectVariant = "default" | "enterprise";

export type SearchableSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  disabled?: boolean;
  variant?: SearchableSelectVariant;
  id?: string;
  name?: string;
  required?: boolean;
  title?: string;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "data-testid"?: string;
};

const DROPDOWN_MIN_WIDTH = 180;
const DROPDOWN_EDGE_GAP = 8;
const DROPDOWN_LIST_HEIGHT = 240;
const DROPDOWN_SEARCH_HEIGHT = 48;
const DROPDOWN_ESTIMATED_HEIGHT = DROPDOWN_LIST_HEIGHT + DROPDOWN_SEARCH_HEIGHT;

const subscribeNoop = () => () => {};

type DropdownPos = {
  top: number;
  left: number;
  width: number;
  above: boolean;
  maxListHeight: number;
};

const variantStyles: Record<
  SearchableSelectVariant,
  {
    panel: string;
    searchWrap: string;
    searchIcon: string;
    searchInput: string;
    list: string;
    empty: string;
    option: string;
    optionHighlighted: string;
    optionActive: string;
    optionDisabled: string;
    check: string;
    placeholder: string;
    chevron: string;
    chevronOpen: string;
  }
> = {
  default: {
    panel:
      "bg-white border border-gray-200 rounded-2xl shadow-[0px_8px_24px_rgba(0,0,0,0.12)]",
    searchWrap: "border-b border-gray-100",
    searchIcon: "text-gray-400",
    searchInput: "text-[12px] text-gray-700 placeholder:text-gray-400",
    list: "[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200",
    empty: "text-gray-400",
    option: "text-gray-700 hover:bg-gray-50",
    optionHighlighted: "bg-gray-100 text-[#0B1215]",
    optionActive: "bg-gray-50 text-[#0B1215] font-semibold",
    optionDisabled: "text-gray-300 cursor-not-allowed",
    check: "text-[#0B1215]",
    placeholder: "text-gray-400",
    chevron: "text-gray-400",
    chevronOpen: "text-gray-500",
  },
  enterprise: {
    panel:
      "bg-[#0A1618]/95 border border-white/10 rounded-[20px] shadow-[0px_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl",
    searchWrap: "border-b border-white/10",
    searchIcon: "text-white/40",
    searchInput: "text-[12px] text-white placeholder:text-white/30",
    list:
      "[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/15 hover:[&::-webkit-scrollbar-thumb]:bg-[#6FA8A6]/40",
    empty: "text-white/40",
    option: "text-white/80 hover:bg-white/[0.06] hover:text-white",
    optionHighlighted: "bg-white/[0.1] text-white",
    optionActive: "bg-[#6FA8A6]/15 text-[#6FA8A6] font-semibold",
    optionDisabled: "text-white/25 cursor-not-allowed",
    check: "text-[#6FA8A6]",
    placeholder: "text-white/40",
    chevron: "text-white/50",
    chevronOpen: "text-[#6FA8A6]",
  },
};

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  className = "",
  disabled = false,
  variant = "default",
  id,
  name,
  required,
  title,
  onBlur,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "data-testid": dataTestId,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [pos, setPos] = useState<DropdownPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const selected = options.find((o) => o.value === value);
  const styles = variantStyles[variant];

  const query = search.trim().toLowerCase();
  const filtered = query
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(query) ||
          o.value.toLowerCase().includes(query),
      )
    : options;

  const calcPos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - DROPDOWN_EDGE_GAP;
    const spaceAbove = rect.top - DROPDOWN_EDGE_GAP;
    const above = spaceBelow < DROPDOWN_ESTIMATED_HEIGHT && spaceAbove > spaceBelow;
    const availableSpace = Math.max(120, above ? spaceAbove : spaceBelow);
    const maxListHeight = Math.min(
      DROPDOWN_LIST_HEIGHT,
      Math.max(80, availableSpace - DROPDOWN_SEARCH_HEIGHT - 8),
    );

    const maxViewportWidth = Math.max(120, window.innerWidth - DROPDOWN_EDGE_GAP * 2);
    const dropWidth = Math.min(
      Math.max(rect.width, DROPDOWN_MIN_WIDTH),
      maxViewportWidth,
    );

    const rawLeft = rect.left;
    const maxLeft = window.innerWidth - dropWidth - DROPDOWN_EDGE_GAP;
    const left =
      rawLeft > maxLeft
        ? Math.max(DROPDOWN_EDGE_GAP, rect.right - dropWidth)
        : Math.max(DROPDOWN_EDGE_GAP, rawLeft);

    setPos({
      top: above ? rect.top : rect.bottom + 6,
      left,
      width: dropWidth,
      above,
      maxListHeight,
    });
  }, []);

  const close = useCallback(
    (restoreFocus = false) => {
      setOpen(false);
      setSearch("");
      onBlur?.();
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [onBlur],
  );

  const toggleDropdown = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (disabled) return;
    if (open) {
      close(true);
      return;
    }
    calcPos();
    const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
    const firstEnabled = options.findIndex((o) => !o.disabled);
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, firstEnabled));
    setSearch("");
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        !triggerRef.current?.contains(e.target as Node) &&
        !dropdownRef.current?.contains(e.target as Node)
      ) {
        close(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    };
    const onScroll = (e: Event) => {
      if (dropdownRef.current?.contains(e.target as Node)) return;
      calcPos();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", calcPos);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", calcPos);
    };
  }, [open, close, calcPos]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => searchRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const pick = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      close(true);
    },
    [onChange, close],
  );

  const moveHighlight = (direction: 1 | -1) => {
    if (filtered.length === 0) return;
    let next = highlightedIndex;
    for (let i = 0; i < filtered.length; i++) {
      next = (next + direction + filtered.length) % filtered.length;
      if (!filtered[next]?.disabled) {
        setHighlightedIndex(next);
        const child = listRef.current?.children[next] as HTMLElement | undefined;
        child?.scrollIntoView({ block: "nearest" });
        return;
      }
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[highlightedIndex];
      if (target && !target.disabled) pick(target);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      calcPos();
      const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
      const firstEnabled = options.findIndex((o) => !o.disabled);
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, firstEnabled));
      setSearch("");
      setOpen(true);
    }
  };

  const dropdown =
    open && pos && mounted
      ? createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: "fixed",
              top: pos.above ? undefined : pos.top,
              bottom: pos.above ? window.innerHeight - pos.top + 6 : undefined,
              left: pos.left,
              width: pos.width,
              zIndex: 99999,
            }}
            className={`overflow-hidden flex flex-col ${styles.panel}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center gap-2 px-3.5 py-2.5 ${styles.searchWrap}`}>
              <Search size={14} className={`shrink-0 ${styles.searchIcon}`} />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => {
                  const nextSearch = e.target.value;
                  setSearch(nextSearch);
                  const q = nextSearch.trim().toLowerCase();
                  const nextFiltered = q
                    ? options.filter(
                        (o) =>
                          o.label.toLowerCase().includes(q) ||
                          o.value.toLowerCase().includes(q),
                      )
                    : options;
                  const firstEnabled = nextFiltered.findIndex((o) => !o.disabled);
                  setHighlightedIndex(Math.max(0, firstEnabled));
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                aria-label="Search options"
                className={`flex-1 min-w-0 outline-none bg-transparent ${styles.searchInput}`}
              />
            </div>

            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className={`overflow-y-auto py-1 ${styles.list}`}
              style={{ maxHeight: pos.maxListHeight }}
            >
              {filtered.length === 0 ? (
                <p className={`text-center text-[12px] py-6 px-3 ${styles.empty}`}>
                  No results found
                </p>
              ) : (
                filtered.map((opt, idx) => {
                  const active = opt.value === value;
                  const highlighted = idx === highlightedIndex && !opt.disabled;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => pick(opt)}
                      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-[12px] text-left transition-colors ${
                        opt.disabled
                          ? styles.optionDisabled
                          : active
                            ? `${styles.optionActive} cursor-pointer`
                            : highlighted
                              ? `${styles.optionHighlighted} cursor-pointer`
                              : `${styles.option} cursor-pointer`
                      }`}
                    >
                      <span className="flex-1 min-w-0 truncate">{opt.label}</span>
                      {active && (
                        <Check size={13} className={`shrink-0 ${styles.check}`} />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-required={required || undefined}
        data-testid={dataTestId}
        title={title ?? selected?.label}
        disabled={disabled}
        onClick={toggleDropdown}
        onKeyDown={handleTriggerKeyDown}
        onPointerDown={(e) => e.stopPropagation()}
        className={`flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
          open && variant === "enterprise"
            ? "border-[#6FA8A6]/50 bg-white/[0.08]"
            : ""
        } ${className}`}
      >
        <span className={`flex-1 min-w-0 truncate ${!selected ? styles.placeholder : ""}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          } ${open ? styles.chevronOpen : styles.chevron}`}
        />
      </button>
      {dropdown}
    </>
  );
}
