"use client";

import {
  Calendar,
  ChevronDown,
  Compass,
  MapPin,
  Minus,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { TripsSearchEntry } from "@/lib/trips-landing";

const MAX_TOTAL_TRAVELERS = 10;
const MAX_CHILDREN = 8;

type OpenPanel = "suggestions" | "date" | "travelers" | null;

type TripsHeroSearchProps = {
  searchIndex: readonly TripsSearchEntry[];
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (queryValue: string) => void;
  selectedDate: string;
  onDateChange: (value: string) => void;
  adults: number;
  childrenCount: number;
  onTravelersChange: (adults: number, children: number) => void;
};

function getBangkokTodayIso(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatDateTrigger(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "Anytime";
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return "Anytime";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function kindBadgeLabel(kind: TripsSearchEntry["kind"]): string {
  switch (kind) {
    case "trip":
      return "Day trip";
    case "destination":
      return "Destination";
    case "stop":
      return "En-route stop";
    default:
      return "Attraction";
  }
}

export function TripsHeroSearch({
  searchIndex,
  query,
  onQueryChange,
  onSubmitSearch,
  selectedDate,
  onDateChange,
  adults,
  childrenCount,
  onTravelersChange,
}: TripsHeroSearchProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const todayBangkok = useSyncExternalStore(
    () => () => {},
    getBangkokTodayIso,
    () => "",
  );

  const listboxId = useId();
  const dateInputId = useId();

  useEffect(() => {
    if (!openPanel) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenPanel(null);
        setActiveIndex(-1);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPanel(null);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPanel]);

  const suggestions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return searchIndex.slice(0, 6);
    }
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return searchIndex
      .filter((entry) => {
        const haystack = [
          entry.title,
          entry.subtitle,
          entry.city,
          entry.kind,
          ...entry.keywords,
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 7);
  }, [query, searchIndex]);

  const totalTravelers = adults + childrenCount;
  const travelersLabel = `${totalTravelers} ${totalTravelers === 1 ? "traveler" : "travelers"}`;
  const dateLabel = formatDateTrigger(selectedDate);
  const suggestionsVisible = openPanel === "suggestions" && suggestions.length > 0;

  const selectSuggestion = (entry: TripsSearchEntry) => {
    onQueryChange(entry.title);
    setOpenPanel(null);
    setActiveIndex(-1);
    onSubmitSearch(entry.title);
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (suggestionsVisible && activeIndex >= 0 && suggestions[activeIndex]) {
      selectSuggestion(suggestions[activeIndex]);
      return;
    }
    setOpenPanel(null);
    setActiveIndex(-1);
    onSubmitSearch(query);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!suggestionsVisible) {
      if (event.key === "ArrowDown" && suggestions.length > 0) {
        event.preventDefault();
        setOpenPanel("suggestions");
        setActiveIndex(0);
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((cur) => (cur + 1 >= suggestions.length ? 0 : cur + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((cur) => (cur <= 0 ? suggestions.length - 1 : cur - 1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpenPanel(null);
      setActiveIndex(-1);
    }
  };

  const updateAdults = (delta: number) => {
    const next = Math.max(1, Math.min(MAX_TOTAL_TRAVELERS - childrenCount, adults + delta));
    onTravelersChange(next, childrenCount);
  };

  const updateChildren = (delta: number) => {
    const maxAllowed = Math.min(MAX_CHILDREN, MAX_TOTAL_TRAVELERS - adults);
    const next = Math.max(0, Math.min(maxAllowed, childrenCount + delta));
    onTravelersChange(adults, next);
  };

  return (
    <section
      data-trips-hero="true"
      className="relative flex min-h-[380px] w-full flex-col justify-center sm:min-h-[440px] lg:min-h-[460px]"
    >
      {/* Full-bleed Thailand hero backdrop with high-contrast scrim for SiteHeader overlay */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#15161C]" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/hero-home.webp" />
          <img
            src="/hero-home-mobile.webp"
            alt=""
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-center"
          />
        </picture>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(21,22,28,0.78)_0%,rgba(21,22,28,0.54)_52%,rgba(21,22,28,0.72)_100%)]" />
      </div>

      {/* Hero content column */}
      <div className="relative z-20 mx-auto w-full max-w-[1200px] px-4 pb-10 pt-[88px] text-center sm:px-5 sm:pb-12 sm:pt-[108px]">
        <h1 className="mx-auto max-w-[300px] text-[28px] font-extrabold leading-[33.6px] tracking-[-0.02em] text-white drop-shadow-xs sm:max-w-[592px] md:text-[36px] md:leading-[43.2px]">
          Private day trips across Thailand
        </h1>
        <p className="mx-auto mt-2.5 max-w-[520px] text-[15px] font-medium leading-[22px] text-white/92">
          Your own private car and local driver with hotel pickup.
        </p>

        {/* Pill search bar + attached popovers */}
        <div ref={containerRef} className="relative mx-auto mt-7 w-full max-w-[358px] sm:mt-9 md:max-w-[706px]">
          <form onSubmit={handleFormSubmit} role="search" aria-label="Search Thailand day trips">
            {/* Desktop rounded-full multi-segment pill */}
            <div className="hidden h-[56px] w-full items-center rounded-full border border-black/20 bg-white p-1 shadow-[2px_1px_10px_rgba(0,0,0,0.06),0_2px_4px_rgba(0,0,0,0.08)] md:flex">
              <div className="flex min-w-0 flex-1 items-center gap-2 pl-3.5 pr-1">
                <Search size={18} className="shrink-0 text-[#5B616E]" aria-hidden="true" />
                <input
                  ref={desktopInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    onQueryChange(e.target.value);
                    setOpenPanel("suggestions");
                    setActiveIndex(-1);
                  }}
                  onFocus={() => setOpenPanel("suggestions")}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Search places or day trips"
                  aria-label="Search places, temples, or day trips"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={suggestionsVisible}
                  aria-controls={listboxId}
                  aria-activedescendant={
                    suggestionsVisible && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
                  }
                  autoComplete="off"
                  className="h-[46px] min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-plum placeholder:text-[#5B616E] focus:outline-none"
                />
                {query.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onQueryChange("");
                      onSubmitSearch("");
                      desktopInputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-[#5B616E] transition hover:bg-canvas hover:text-plum"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>

              <span className="h-6 w-px shrink-0 bg-black/15" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setOpenPanel((cur) => (cur === "date" ? null : "date"))}
                aria-expanded={openPanel === "date"}
                aria-label={`Trip date: ${dateLabel}`}
                className="flex h-[46px] w-[134px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-full px-3.5 text-[15px] font-semibold text-plum transition hover:bg-canvas"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Calendar size={16} className="shrink-0 text-[#5B616E]" aria-hidden="true" />
                  <span className={`truncate ${selectedDate ? "text-plum" : "text-[#5B616E]"}`}>
                    {dateLabel}
                  </span>
                </span>
                <ChevronDown
                  size={15}
                  className={`shrink-0 text-[#5B616E] transition-transform ${openPanel === "date" ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              <span className="h-6 w-px shrink-0 bg-black/15" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setOpenPanel((cur) => (cur === "travelers" ? null : "travelers"))}
                aria-expanded={openPanel === "travelers"}
                aria-label={`Travelers: ${travelersLabel}`}
                className="flex h-[46px] w-[156px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-full px-3.5 text-[15px] font-semibold text-plum transition hover:bg-canvas"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Users size={16} className="shrink-0 text-[#5B616E]" aria-hidden="true" />
                  <span className="truncate">{travelersLabel}</span>
                </span>
                <ChevronDown
                  size={15}
                  className={`shrink-0 text-[#5B616E] transition-transform ${openPanel === "travelers" ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              <button
                type="submit"
                className="ml-1 h-[46px] shrink-0 cursor-pointer rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
              >
                Search
              </button>
            </div>

            {/* Mobile compact single rounded-full pill */}
            <div className="flex h-[56px] w-full items-center rounded-full border border-black/20 bg-white p-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.22)] md:hidden">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-2.5 pr-1">
                <Search size={17} className="shrink-0 text-[#5B616E]" aria-hidden="true" />
                <input
                  ref={mobileInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    onQueryChange(e.target.value);
                    setOpenPanel("suggestions");
                    setActiveIndex(-1);
                  }}
                  onFocus={() => setOpenPanel("suggestions")}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Search places or trips"
                  aria-label="Search places, temples, or day trips"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={suggestionsVisible}
                  aria-controls={listboxId}
                  aria-activedescendant={
                    suggestionsVisible && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
                  }
                  autoComplete="off"
                  className="h-[44px] min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-plum placeholder:text-[#5B616E] focus:outline-none"
                />
              </div>

              <span className="h-5 w-px shrink-0 bg-black/15" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setOpenPanel((cur) => (cur === "date" ? null : "date"))}
                aria-expanded={openPanel === "date"}
                aria-label={`Trip date: ${dateLabel}`}
                className="flex min-h-tap shrink-0 cursor-pointer items-center px-2.5 text-[13.5px] font-semibold text-[#5B616E] whitespace-nowrap"
              >
                {dateLabel}
              </button>

              <button
                type="submit"
                aria-label="Search Thailand trips"
                className="flex min-h-tap shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand px-4 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
              >
                Search
              </button>
            </div>

            {/* Mobile subtle travelers trigger below pill */}
            <div className="mt-2.5 flex justify-center md:hidden">
              <button
                type="button"
                onClick={() => setOpenPanel((cur) => (cur === "travelers" ? null : "travelers"))}
                aria-expanded={openPanel === "travelers"}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-black/40 px-3.5 text-[13px] font-semibold text-white backdrop-blur-xs transition hover:bg-black/55"
              >
                <Users size={14} aria-hidden="true" />
                <span>{travelersLabel}</span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>
          </form>

          {/* Accessible autocomplete listbox */}
          {suggestionsVisible && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Thailand destinations, trips, and sightseeing stops"
              className="absolute inset-x-0 top-[calc(100%+8px)] z-30 max-h-[320px] overflow-y-auto rounded-2xl border border-black/12 bg-white p-1.5 text-left shadow-[0_14px_34px_rgba(21,22,28,0.18)] md:right-auto md:w-[440px]"
            >
              {suggestions.map((entry, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={`${entry.kind}:${entry.title}`}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSuggestion(entry)}
                      className={`flex min-h-tap w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                        isActive ? "bg-brand-soft text-plum" : "hover:bg-canvas"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-deep">
                          {entry.kind === "destination" ? (
                            <MapPin size={15} aria-hidden="true" />
                          ) : entry.kind === "trip" ? (
                            <Compass size={15} aria-hidden="true" />
                          ) : (
                            <Sparkles size={15} aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold text-plum">
                            {entry.title}
                          </span>
                          <span className="block truncate text-[12.5px] text-[#5B616E]">
                            {entry.subtitle}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 rounded-md bg-canvas px-2 py-0.5 text-[11px] font-semibold text-[#5B616E]">
                        {kindBadgeLabel(entry.kind)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Date picker popover */}
          {openPanel === "date" && (
            <div
              role="dialog"
              aria-label="Choose trip date"
              className="absolute inset-x-0 top-[calc(100%+8px)] z-30 rounded-2xl border border-black/12 bg-white p-4 text-left text-plum shadow-[0_14px_34px_rgba(21,22,28,0.18)] md:left-auto md:right-[140px] md:w-[300px]"
            >
              <label htmlFor={dateInputId} className="block text-[13px] font-bold text-plum">
                When are you traveling?
              </label>
              <p className="mt-0.5 text-[12.5px] text-[#5B616E]">
                Thailand time (Asia/Bangkok)
              </p>
              <input
                id={dateInputId}
                type="date"
                min={todayBangkok || undefined}
                value={selectedDate}
                onChange={(e) => onDateChange(e.target.value)}
                className="mt-3 h-11 w-full rounded-xl border border-black/15 bg-canvas px-3 text-[16px] font-semibold text-plum focus:border-brand-deep focus:outline-none"
              />
              <div className="mt-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDateChange("");
                    setOpenPanel(null);
                  }}
                  className="min-h-tap cursor-pointer rounded-full px-3 text-[13.5px] font-semibold text-brand-deep transition hover:bg-brand-soft"
                >
                  Anytime
                </button>
                <button
                  type="button"
                  onClick={() => setOpenPanel(null)}
                  className="min-h-tap cursor-pointer rounded-full bg-brand px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Travelers stepper popover */}
          {openPanel === "travelers" && (
            <div
              role="dialog"
              aria-label="Select travelers"
              className="absolute inset-x-0 top-[calc(100%+8px)] z-30 rounded-2xl border border-black/12 bg-white p-4 text-left text-plum shadow-[0_14px_34px_rgba(21,22,28,0.18)] md:left-auto md:right-0 md:w-[292px]"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-bold text-plum">Adults</p>
                    <p className="text-[12.5px] text-[#5B616E]">Age 12 and over</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => updateAdults(-1)}
                      disabled={adults <= 1}
                      aria-label="Decrease adults"
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-black/15 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span className="w-6 text-center text-[15px] font-bold text-plum">{adults}</span>
                    <button
                      type="button"
                      onClick={() => updateAdults(1)}
                      disabled={totalTravelers >= MAX_TOTAL_TRAVELERS}
                      aria-label="Increase adults"
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-black/15 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-black/[0.08] pt-3.5">
                  <div>
                    <p className="text-[14px] font-bold text-plum">Children</p>
                    <p className="text-[12.5px] text-[#5B616E]">Age 0–11</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => updateChildren(-1)}
                      disabled={childrenCount <= 0}
                      aria-label="Decrease children"
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-black/15 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <span className="w-6 text-center text-[15px] font-bold text-plum">
                      {childrenCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateChildren(1)}
                      disabled={childrenCount >= MAX_CHILDREN || totalTravelers >= MAX_TOTAL_TRAVELERS}
                      aria-label="Increase children"
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-black/15 text-plum transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/[0.08] pt-3">
                <p className="text-[12px] text-[#5B616E]">Up to 10 travelers per van</p>
                <button
                  type="button"
                  onClick={() => setOpenPanel(null)}
                  className="min-h-tap cursor-pointer rounded-full bg-brand px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
