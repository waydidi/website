import Link from "next/link";

type FooterLink = { label: string; href: string };

/**
 * One group of footer navigation links.
 * Always open on every viewport: on mobile (< sm) renders full-width 50px rows separated strictly
 * by subtle horizontal hairlines between items; on tablet/desktop (sm+) renders an open divider-free column.
 */
export function FooterLinkGroup({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <div>
      <h3 className="text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-white">
        {title}
      </h3>
      <ul className="mt-2 divide-y divide-white/15 sm:mt-4 sm:divide-y-0 sm:space-y-3">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="flex min-h-[50px] w-full items-center py-4 text-[16px] font-normal leading-[1.15] tracking-[-0.015em] text-white/90 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:min-h-0 sm:py-0 sm:text-[14.5px] sm:leading-6 sm:text-white/85"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
