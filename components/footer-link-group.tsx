import Link from "next/link";
import { ChevronDown } from "lucide-react";

type FooterLink = { label: string; href: string };

/**
 * One group of footer links. Phones: a section that opens and closes (title, chevron, thin line
 * above; below the last group, the footer's own divider closes the list). From `sm` up: a plain
 * column, always open.
 * Uses <details>, so it works without JavaScript and with the keyboard.
 */
export function FooterLinkGroup({ title, links }: { title: string; links: FooterLink[] }) {
  return <div className="border-t border-white/15 sm:border-0">
    <details className="group sm:hidden">
      <summary className="flex min-h-[58px] cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[18px] font-bold tracking-[-0.01em] text-white [&::-webkit-details-marker]:hidden">
        <h3>{title}</h3>
        <ChevronDown size={20} strokeWidth={2.2} aria-hidden="true" className="shrink-0 text-white/85 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ul className="divide-y divide-white/15 pb-3 text-[15.5px] text-white/95">
        {links.map((link) => <li key={link.href}><Link href={link.href} className="flex min-h-[48px] items-center py-2.5 transition hover:text-white hover:underline">{link.label}</Link></li>)}
      </ul>
    </details>
    <div className="hidden sm:block">
      <h3 className="text-[15.5px] font-bold tracking-[-0.01em] text-white">{title}</h3>
      <ul className="mt-4 space-y-2.5 text-[14px] leading-6 text-white/85">
        {links.map((link) => <li key={link.href}><Link href={link.href} className="transition hover:text-white hover:underline">{link.label}</Link></li>)}
      </ul>
    </div>
  </div>;
}
