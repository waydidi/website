"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function CopyCodeButton({
  code,
  preview = false,
  size = "md",
  className = "",
}: {
  code: string;
  preview?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    if (preview || !code) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const input = document.createElement("textarea");
        input.value = code;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  const sizing =
    size === "sm"
      ? "min-h-11 px-3.5 text-xs"
      : "min-h-11 px-5 text-sm";

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? `Copied ${code}` : `Copy code ${code}`}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${sizing} ${
        copied
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-orange-300 bg-white text-ink hover:border-brand hover:bg-orange-50"
      } ${className}`}
    >
      {copied ? (
        <>
          <Check size={15} aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy size={15} aria-hidden="true" />
          <span>Copy code</span>
        </>
      )}
    </button>
  );
}
