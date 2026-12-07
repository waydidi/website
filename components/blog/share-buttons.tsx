"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

// Share an article to chat apps and social networks, or copy its link.
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const targets = [
    { name: "LINE", href: `https://social-plugins.line.me/lineit/share?url=${u}`, bg: "#06C755", label: "L" },
    { name: "WhatsApp", href: `https://wa.me/?text=${t}%20${u}`, bg: "#25D366", label: "W" },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}`, bg: "#1877F2", label: "f" },
    { name: "X", href: `https://twitter.com/intent/tweet?url=${u}&text=${t}`, bg: "#111827", label: "𝕏" },
  ];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">
      <span className="sr-only">Share this guide</span>
      {targets.map((s) => (
        <a
          key={s.name}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Share on ${s.name}`}
          title={s.name}
          className="grid size-11 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 sm:size-10"
          style={{ background: s.bg }}
        >
          {s.label}
        </a>
      ))}
      <button
        type="button"
        onClick={copy}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-white px-4 text-[13.5px] font-semibold text-[#111827] transition hover:border-[#D1D5DB] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:h-10 sm:px-3.5"
      >
        {copied ? (
          <>
            <Check size={15} className="text-[#047857]" aria-hidden="true" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Link2 size={15} aria-hidden="true" />
            <span>Copy link</span>
          </>
        )}
      </button>
    </div>
  );
}
