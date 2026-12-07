"use client";

import { useState } from "react";
import { Star } from "lucide-react";

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very good",
  5: "Excellent",
};

export function StarRatingDisplay({
  rating,
  size = "md",
  className = "",
}: {
  rating: number;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const rounded = Math.round(Math.max(0, Math.min(5, rating)) * 2) / 2;
  const px = size === "sm" ? 14 : size === "lg" ? 22 : 17;
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${className}`}
      role="img"
      aria-label={`${rating.toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((index) => {
        const filled = index <= Math.round(rounded);
        return (
          <Star
            key={index}
            size={px}
            aria-hidden="true"
            className={
              filled
                ? "fill-brand text-brand"
                : "fill-[#ECEEF2] text-[#D8DCE3]"
            }
          />
        );
      })}
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  label,
  size = "md",
  id,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  size?: "sm" | "md" | "lg";
  id?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? value;
  const px = size === "sm" ? 20 : size === "lg" ? 30 : 24;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        id={id}
        role="radiogroup"
        aria-label={label}
        className="inline-flex items-center gap-1"
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = star <= active;
          const isSelected = star === value;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${star} ${star === 1 ? "star" : "stars"} — ${RATING_LABELS[star]}`}
              onMouseEnter={() => setHovered(star)}
              onFocus={() => setHovered(star)}
              onBlur={() => setHovered(null)}
              onClick={() => onChange(star)}
              className="grid min-h-tap min-w-[38px] cursor-pointer place-items-center rounded-lg transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              <Star
                size={px}
                aria-hidden="true"
                className={
                  isFilled
                    ? "fill-brand text-brand transition-colors"
                    : "fill-[#F2F4F8] text-[#CBD2DC] transition-colors"
                }
              />
            </button>
          );
        })}
      </div>
      {active > 0 && (
        <span className="text-[13px] font-semibold text-brand-deep">
          {active}/5 · {RATING_LABELS[active]}
        </span>
      )}
    </div>
  );
}
