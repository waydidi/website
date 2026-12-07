"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, List, X } from "lucide-react";

// Mobile bar that appears once the reader scrolls: "Contents" opens the table of
// contents, and "Book this ride" goes to the search with the guide's route filled in.
export function ArticleBar({
  headings,
  bookHref,
}: {
  headings: { id: string; text: string }[];
  bookHref?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 500);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const syncMenuState = () => {
      const isMenuOpen = document.documentElement.hasAttribute("data-site-menu-open");
      setMenuOpen(isMenuOpen);
      if (isMenuOpen) setOpen(false);
    };
    syncMenuState();
    const observer = new MutationObserver(syncMenuState);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-site-menu-open"],
    });
    return () => observer.disconnect();
  }, []);

  if (!headings.length && !bookHref) return null;

  const shown = visible && !menuOpen;

  return (
    <div
      data-article-bar="true"
      aria-hidden={!shown || undefined}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#E5E7EB] bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_16px_rgba(17,24,39,0.06)] backdrop-blur-md transition-transform duration-200 lg:hidden ${
        shown ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}
    >
      {open && (
        <nav
          aria-label="Contents"
          className="mb-3 max-h-[50vh] overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-2.5 shadow-lg"
        >
          <p className="flex items-center justify-between px-2 py-1 text-[13px] font-bold uppercase tracking-[0.06em] text-[#6B7280]">
            <span>In this guide</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close contents"
              className="grid size-9 cursor-pointer place-items-center rounded-full text-[#374151] hover:bg-slate-100"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </p>
          <ol className="mt-1 space-y-0.5">
            {headings.map((h, index) => (
              <li key={h.id}>
                <a
                  href={`#${h.id}`}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-2 rounded-xl px-2.5 py-2 text-[14.5px] font-medium text-[#111827] hover:bg-[#FFF6EB] hover:text-brand-deep"
                >
                  <span className="w-5 shrink-0 tabular-nums text-[#9CA3AF]">{index + 1}.</span>
                  <span>{h.text}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex gap-2">
        {headings.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-[#D1D5DB] bg-white px-4 text-[14.5px] font-semibold text-[#111827] transition hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <List size={17} aria-hidden="true" />
            <span>Contents</span>
          </button>
        )}
        {bookHref && (
          <Link
            href={bookHref}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-brand px-4 text-[15px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <span>Book this ride</span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
