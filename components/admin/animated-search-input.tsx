"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";

export function AnimatedSearchInput({
  text,
  onFocus,
  onBlur,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { text: string }) {
  const [visible, setVisible] = useState(text);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (focused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 1000);
      setVisible(text.slice(0, Math.ceil(progress * text.length)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, focused]);

  return (
    <input
      {...props}
      type="search"
      placeholder={focused ? text : visible}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
    />
  );
}
