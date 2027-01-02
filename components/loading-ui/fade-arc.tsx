import { useId, type CSSProperties, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type FadeArcProps = ComponentProps<"svg"> & {
  /** Animation cycle duration (e.g. "0.95s", "1s", or milliseconds as a number). */
  duration?: string | number;
  /** Spin direction: "normal" (clockwise) or "reverse" (counter-clockwise). */
  spinDirection?: "normal" | "reverse";
};

export function FadeArc({
  className,
  style,
  duration,
  spinDirection,
  role,
  "aria-label": ariaLabel,
  "aria-hidden": ariaHidden,
  ...props
}: FadeArcProps) {
  const baseId = useId().replace(/:/g, "");
  const leadingGradientId = `${baseId}-leading`;
  const trailingGradientId = `${baseId}-trailing`;
  const isHidden = ariaHidden === true || ariaHidden === "true";

  const mergedStyle: CSSProperties | undefined =
    duration !== undefined || spinDirection !== undefined || style
      ? ({
          ...style,
          ...(duration !== undefined
            ? { "--duration": typeof duration === "number" ? `${duration}ms` : duration }
            : {}),
          ...(spinDirection !== undefined ? { animationDirection: spinDirection } : {}),
        } as CSSProperties)
      : undefined;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      role={role ?? (isHidden ? undefined : "status")}
      aria-label={ariaLabel ?? (isHidden ? undefined : "Loading")}
      aria-hidden={ariaHidden}
      className={cn("size-4 shrink-0 text-brand loading-ui-fade-arc", className)}
      style={mergedStyle}
      {...props}
    >
      <defs>
        <linearGradient
          id={leadingGradientId}
          x1="50%"
          x2="50%"
          y1="5.271%"
          y2="91.793%"
        >
          <stop offset="0%" stopColor="currentColor" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient
          id={trailingGradientId}
          x1="50%"
          x2="50%"
          y1="15.24%"
          y2="87.15%"
        >
          <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <path
        d="M8.749.021a1.5 1.5 0 0 1 .497 2.958A7.5 7.5 0 0 0 3 10.375a7.5 7.5 0 0 0 7.5 7.5v3c-5.799 0-10.5-4.7-10.5-10.5C0 5.23 3.726.865 8.749.021"
        transform="translate(1.5 1.625)"
        fill={`url(#${leadingGradientId})`}
      />
      <path
        d="M15.392 2.673a1.5 1.5 0 0 1 2.119-.115A10.48 10.48 0 0 1 21 10.375c0 5.8-4.701 10.5-10.5 10.5v-3a7.5 7.5 0 0 0 5.007-13.084a1.5 1.5 0 0 1-.115-2.118"
        transform="translate(1.5 1.625)"
        fill={`url(#${trailingGradientId})`}
      />
    </svg>
  );
}
