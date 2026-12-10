"use client";
import { allowedStaffRoute, type StaffRole } from "@/lib/staff-security";

import {
  BookOpen,
  CalendarPlus,
  FileText,
  MapPinned,
  Plus,
  UserPlus,
  Users, MessageCircle,
  Newspaper,
  TicketPercent, Gift, Route, Building2, LayoutDashboard, BarChart3, ChevronDown, ChevronLeft, ChevronRight, Search, Settings, Contrast } from "lucide-react";
import Link from "next/link";
import { ChatSectionPicker } from "@/components/chat-admin/section-picker";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { WaydidiLogo, WaydidiMark, WaydidiWordmark } from "@/components/waydidi-logo";
import { NotificationBell } from "@/components/admin-settings/notification-bell";
import { OPEN_SETTINGS_EVENT, SettingsDialog } from "@/components/admin-settings/settings-dialog";
import { useScrollHidden } from "@/components/use-scroll-hidden";

// "/admin" (Dashboard) only matches itself; other tabs also match their sub-pages.
const PARTNER_TABS = [{ href: "/admin/drivers", label: "Drivers" }, { href: "/admin/storefronts", label: "Stores" }, { href: "/admin/agencies", label: "Agencies" }, { href: "/admin/affiliates", label: "Affiliates" }];
const isPartnersPath = (pathname: string) => pathname === "/admin/partners" || PARTNER_TABS.some(t => pathname === t.href || pathname.startsWith(`${t.href}/`));
const FINANCIAL_TABS = [{ href: "/admin/payments", label: "Payments" }, { href: "/admin/reports", label: "Reports" }, { href: "/admin/trips/commissions", label: "Commissions" }];
const isFinancialsPath = (pathname: string) => pathname === "/admin/financials" || FINANCIAL_TABS.some(t => pathname === t.href || pathname.startsWith(`${t.href}/`));
const isActive = (pathname: string, href: string) => href === "/admin/trips" && isFinancialsPath(pathname) ? false : (href === "/admin" ? pathname === "/admin" : (href === "/admin/partners" && isPartnersPath(pathname)) || (href === "/admin/financials" && isFinancialsPath(pathname)) || pathname.startsWith(href) || (href === "/admin/pricing" && (pathname.startsWith("/admin/hourly") || pathname.startsWith("/admin/seasons"))));

const tabs = [
  { href: "/admin/crm", label: "CRM", mobileLabel: "CRM", title: "Customer management", icon: Users },
  { href: "/admin/financials", label: "Financials", mobileLabel: "Financials", title: "Financials", icon: BarChart3 },
  { href: "/admin/chat", label: "Website chat", mobileLabel: "Chat", title: "Website chat", icon: MessageCircle },
  { href: "/admin/delivery-reviews", label: "Delivery reviews", mobileLabel: "Deliveries", title: "Delivery reviews", icon: MessageCircle },
  { href: "/admin/blog", label: "Blog", mobileLabel: "Blog", title: "Blog", icon: Newspaper },
  {
    href: "/admin",
    label: "Dashboard",
    mobileLabel: "Dashboard",
    title: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/admin/bookings",
    label: "Bookings",
    mobileLabel: "Bookings",
    title: "Bookings",
    icon: BookOpen,
  },

  {
    href: "/admin/pricing",
    label: "Fare management",
    mobileLabel: "Fares",
    title: "Fare management",
    icon: MapPinned,
  },
  {
    href: "/admin/users",
    label: "Users",
    mobileLabel: "Users",
    title: "Users",
    icon: Users,
  },
  {
    href: "/admin/promotions",
    label: "Promotions",
    mobileLabel: "Promos",
    title: "Promotions",
    icon: TicketPercent,
  },
  {
    href: "/admin/partners",
    label: "Partners",
    mobileLabel: "Partners",
    title: "Partners",
    icon: Building2,
  },
  {
    href: "/admin/gifts",
    label: "Giveaways",
    mobileLabel: "Giveaways",
    title: "Giveaways",
    icon: Gift,
  },
  { href: "/admin/profile", label: "Settings", mobileLabel: "Settings", title: "Settings", icon: Settings },
  { href: "/admin/translations", label: "Translations", mobileLabel: "Translate", title: "Website translations", icon: Newspaper },
  { href: "/admin/writing-assistant", label: "Writing assistant", mobileLabel: "Writing", title: "Writing assistant", icon: Newspaper },
  { href: "/admin/trips/packages", label: "Trip packages", mobileLabel: "Packages", title: "Trip packages", icon: Route },
  { href: "/admin/trips/live", label: "Live today", mobileLabel: "Live", title: "Live today", icon: Route },
  { href: "/admin/trips", label: "Trip planner", mobileLabel: "Planner", title: "Trip planner", icon: Route },
  { href: "/admin/attractions", label: "Attractions", mobileLabel: "Places", title: "Attractions", icon: Route },
  { href: "/admin/route-stops", label: "Transfer stops", mobileLabel: "Stops", title: "Transfer stops", icon: Route },
  { href: "/admin/operations", label: "Dispatch center", mobileLabel: "Dispatch", title: "Dispatch center", icon: MapPinned },
  { href: "/admin/audit-logs", label: "Audit logs", mobileLabel: "Audit", title: "Audit logs", icon: Settings },
  { href: "/admin/suppliers", label: "Supplier contacts", mobileLabel: "Suppliers", title: "Supplier contacts", icon: Route },


];

type NavLink = { href: string; label: string; icon?: typeof BookOpen; match?: (pathname: string, tab: string | null) => boolean };
type NavGroup = NavLink & { children?: NavLink[] };


// Sidebar: groups with sub-pages open as dropdowns (ShopZen-style).
const SECTIONS: { title?: string; items: NavGroup[] }[] = [
  { items: [
    { href: "/admin/crm", label: "CRM", icon: Users },
    { href: "/admin/quotations", label: "Quotations", icon: BookOpen },
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/bookings", label: "Bookings", icon: BookOpen, children: [
      { href: "/admin/bookings?type=transfer", label: "Transfer", match: (p, t) => p.startsWith("/admin/bookings") && t !== "hourly" && t !== "tour" },
      { href: "/admin/bookings?type=hourly", label: "By the hour", match: (p, t) => p.startsWith("/admin/bookings") && t === "hourly" },
      { href: "/admin/bookings?type=tour", label: "Tour", match: (p, t) => p.startsWith("/admin/bookings") && t === "tour" },
    ] },
    { href: "/admin/writing-assistant", label: "Writing assistant", icon: Newspaper },
    { href: "/admin/trips", label: "Trip planner", icon: Route, children: [
      { href: "/admin/trips", label: "Smart trips", match: (p) => p === "/admin/trips" || (p.startsWith("/admin/trips/") && !p.startsWith("/admin/trips/live") && !p.startsWith("/admin/trips/commissions") && !p.startsWith("/admin/trips/packages")) },
      { href: "/admin/trips/packages", label: "Packages" },
      { href: "/admin/trips/live", label: "Live today" },
      { href: "/admin/attractions", label: "Attractions" },
      { href: "/admin/route-stops", label: "Transfer stops" },
      { href: "/admin/suppliers", label: "Supplier contacts" },
    ] },
    { href: "/admin/financials", label: "Financials", icon: BarChart3 },
    { href: "/admin/pricing", label: "Fare management", icon: MapPinned, children: [
      { href: "/admin/pricing", label: "Areas" },
      { href: "/admin/hourly", label: "Hourly" },
      { href: "/admin/seasons", label: "Seasons" },
    ] },
  ] },
  { title: "Marketing", items: [
    { href: "/admin/promotions", label: "Promotions", icon: TicketPercent },
    { href: "/admin/gifts", label: "Giveaways", icon: Gift, children: [
      { href: "/admin/gifts", label: "Tier gifts", match: (p) => p === "/admin/gifts" },
      { href: "/admin/gifts/mystery", label: "Mystery gifts" },
    ] },
    { href: "/admin/blog", label: "Blog", icon: Newspaper },
    { href: "/admin/translations", label: "Translations", icon: Newspaper },
  ] },
  { title: "Operations", items: [
    { href: "/admin/operations", label: "Dispatch center", icon: MapPinned },
    { href: "/admin/cost-approvals", label: "Cost approvals", icon: BarChart3 },
    { href: "/admin/vehicles", label: "Vehicles", icon: Route },
    { href: "/admin/chat", label: "Website chat", icon: Users },
    { href: "/admin/ai-activity", label: "AI activity", icon: MessageCircle },
    { href: "/admin/delivery-reviews", label: "Delivery reviews", icon: MessageCircle },
    { href: "/admin/audit-logs", label: "Audit logs", icon: Settings },
    { href: "/admin/users", label: "Customers", icon: Users },
    { href: "/admin/partners", label: "Partners", icon: Building2 },
  ] },
];

const linkActive = (l: NavLink, p: string, t: string | null) => { const h = l.href.split("?")[0]; return l.match ? l.match(p, t) : h === "/admin" ? p === h : h === "/admin/partners" ? isPartnersPath(p) : h === "/admin/financials" ? isFinancialsPath(p) : p.startsWith(h); };
const groupActive = (g: NavGroup, p: string, t: string | null) => (g.children ? g.children.some((c) => linkActive(c, p, t)) : linkActive(g, p, t));
const ALL_PAGES = SECTIONS.flatMap((s) => s.items.flatMap((g) => (g.children ? g.children.map((c) => ({ href: c.href, label: `${g.label} · ${c.label}` })) : [{ href: g.href, label: g.label }]))).concat({ href: "/admin/settings", label: "Settings" });

// Shortcuts to actions that live inside pages, found by what they do.
const FEATURES: { href: string; label: string; keywords: string }[] = [
  { href: "/admin/bookings", label: "Create a booking (Create button)", keywords: "new booking add create manual" },
  { href: "/admin/bookings?view=bin", label: "Bin & restore (deleted bookings)", keywords: "bin trash deleted restore recycle" },
  { href: "/admin/bookings?mode=calendar", label: "Bookings calendar", keywords: "calendar schedule month" },
  { href: "/admin/bookings?mode=board", label: "Bookings board", keywords: "board kanban status" },
  { href: "/admin/drivers", label: "Add or manage drivers", keywords: "driver add new assign outsource" },
  { href: "/admin/storefronts", label: "Partners · Stores", keywords: "partners stores storefront commission" },
  { href: "/admin/agencies", label: "Partners · Agencies", keywords: "partners agency agencies hotels" },
  { href: "/admin/affiliates", label: "Partners · Affiliates & Partner Hub", keywords: "partners affiliate affiliates partner hub hotels stores creators referral payout commission" },
  { href: "/admin/promotions", label: "Create a promo code", keywords: "promo coupon discount code voucher" },
  { href: "/admin/hourly", label: "Hourly prices", keywords: "hour hourly rate price city-to-city" },
  { href: "/admin/pricing", label: "Transfer prices & areas", keywords: "fare price area route zone toll" },
  { href: "/admin/payments", label: "Payments & refunds", keywords: "payment refund payso transfer cash paid" },
  { href: "/admin/trips/commissions", label: "Financials · Commissions", keywords: "financials commission agency payout" },
  { href: "/admin/reports", label: "Financials · Reports", keywords: "financials revenue report discounts" },
  { href: "/admin/reports?tab=payouts", label: "Driver payouts", keywords: "payout driver pay cost salary" },
  { href: "/admin/settings", label: "Settings & admin password", keywords: "settings password account email" },
];
type Hit = { group: string; label: string; detail?: string; href: string };

type NavCounts = {
  bookingsUnassignedSoon: number;
  chatUnread: number;
  costApprovalsPending: number;
  quotationsWaiting: number;
};

const QUICK_JUMPS: { href: string; label: string; detail: string }[] = [
  { href: "/admin/bookings", label: "Bookings", detail: "Manage upcoming rides and assignments" },
  { href: "/admin/operations", label: "Dispatch center", detail: "Live driver tracking and alerts" },
  { href: "/admin/quotations", label: "Quotations", detail: "Pending customer quotes" },
  { href: "/admin/trips", label: "Trip planner", detail: "Smart multi-day trips and packages" },
];

const QUICK_CREATE_ITEMS = [
  { href: "/admin/bookings", label: "New booking", icon: CalendarPlus },
  { href: "/admin/quotations", label: "New quotation", icon: FileText },
  { href: "/admin/trips", label: "New smart trip", icon: Route },
  { href: "/admin/drivers", label: "Add driver", icon: UserPlus },
  { href: "/admin/promotions", label: "New promotion", icon: TicketPercent },
] as const;

const capCount = (n: number) => (n > 99 ? "99+" : String(n));

function QuickCreateMenu({ role }: { role: StaffRole }) {
  const items = QUICK_CREATE_ITEMS.filter((item) => allowedStaffRoute(role, item.href, "GET"));
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Quick create"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF8A05] px-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#e97e00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:px-3.5"
        >
          <Plus size={17} aria-hidden="true" />
          <span className="hidden sm:inline">Create</span>
          <ChevronDown size={14} className="hidden opacity-90 sm:inline" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-52 rounded-xl border-slate-200 bg-white p-1.5 text-slate-900 shadow-lg"
      >
        {items.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild className="rounded-lg px-3 py-2.5 text-[14px] font-medium">
            <Link href={href} className="flex w-full items-center gap-2.5">
              <Icon size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PageSearch({ role }: { role: StaffRole }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<{ q: string; hits: Hit[] }>({ q: "", hits: [] });
  const term = q.trim().toLowerCase();
  const quickJumps: Hit[] = QUICK_JUMPS
    .filter((item) => allowedStaffRoute(role, item.href, "GET"))
    .map((item) => ({ group: "Quick jumps", label: item.label, detail: item.detail, href: item.href }));
  const local: Hit[] = term ? [
    ...ALL_PAGES.filter((x) => x.label.toLowerCase().includes(term)).map((x) => ({ group: "Pages", label: x.label, href: x.href })),
    ...FEATURES.filter((f) => `${f.label} ${f.keywords}`.toLowerCase().includes(term)).map((f) => ({ group: "Actions", label: f.label, href: f.href })),
  ].slice(0, 8) : [];
  const results = term ? [...local, ...(remote.q === term ? remote.hits : [])] : quickJumps;
  useEffect(() => {
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      fetch(`/api/admin/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => r.ok ? r.json() as Promise<{ hits: Hit[] }> : { hits: [] })
        .then((d) => setRemote({ q: term, hits: d.hits })).catch(() => undefined);
    }, 200);
    return () => { window.clearTimeout(t); ctrl.abort(); };
  }, [term]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || (e.target instanceof HTMLElement && e.target.isContentEditable);
      if (isCmdK || (e.key === "/" && !inField)) {
        e.preventDefault();
        const input = document.getElementById("admin-search") as HTMLInputElement | null;
        input?.focus();
        setOpen(true);
        setActive(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const go = (href: string) => { setQ(""); setOpen(false); setActive(0); router.push(href); };
  const sel = Math.min(active, Math.max(0, results.length - 1));
  const showDropdown = open && (Boolean(term) || quickJumps.length > 0);
  return <div className="relative w-full max-w-[460px]">
    <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
    <input id="admin-search" type="search" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive((sel + 1) % Math.max(1, results.length)); }
        if (e.key === "ArrowUp") { e.preventDefault(); setActive((sel - 1 + results.length) % Math.max(1, results.length)); }
        if (e.key === "Enter" && results[sel]) go(results[sel].href);
        if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); }
      }}
      placeholder="Search bookings, customers, drivers, pages…" aria-label="Search the admin panel" autoComplete="off" role="combobox" aria-expanded={showDropdown && results.length > 0} aria-controls="admin-search-results"
      className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-16 text-[15px] outline-none placeholder:text-slate-500 focus:border-brand focus:ring-2 focus:ring-brand/15" />
    <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11.5px] font-semibold tracking-[0.08em] text-slate-500">⌘K</kbd>
    {showDropdown && <ul id="admin-search-results" role="listbox" className="absolute inset-x-0 top-12 z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
      {results.length === 0 && <li className="px-4 py-3 text-[14px] text-slate-500">{term.length < 2 ? "Keep typing…" : "No matches"}</li>}
      {results.map((r, i) => <li key={`${r.group}-${r.href}-${r.label}`} role="option" aria-selected={i === sel}>
        {(i === 0 || results[i - 1].group !== r.group) && <p className="px-4 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">{r.group}</p>}
        <button type="button" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => go(r.href)} className={`block w-full px-4 py-2 text-left ${i === sel ? "bg-orange-50" : ""}`}>
          <span className="block truncate text-[14px] font-medium text-slate-900">{r.label}</span>
          {r.detail && <span className="block truncate text-[12px] text-slate-500">{r.detail}</span>}
        </button>
      </li>)}
    </ul>}
  </div>;
}


// Light/dark icon: a circle split into a white half and a black half.
export default function AdminShell({
  children,role="owner",
}: {
  email?: string;
  role?: StaffRole;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = params?.get("tab") ?? params?.get("type") ?? params?.get("view") ?? null;
  const [collapsed, setCollapsed] = useState(false);
  // Live sidebar badge counts polled every 25s (gracefully falls back to /api/admin/chat?summary=1 on 404).
  const [navCounts, setNavCounts] = useState<NavCounts>({
    bookingsUnassignedSoon: 0,
    chatUnread: 0,
    costApprovalsPending: 0,
    quotationsWaiting: 0,
  });
  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const res = await fetch("/api/admin/nav-counts", { cache: "no-store" });
        if (res.ok) {
          const d = (await res.json()) as Partial<NavCounts>;
          if (live) {
            setNavCounts({
              bookingsUnassignedSoon: Number(d.bookingsUnassignedSoon) || 0,
              chatUnread: Number(d.chatUnread) || 0,
              costApprovalsPending: Number(d.costApprovalsPending) || 0,
              quotationsWaiting: Number(d.quotationsWaiting) || 0,
            });
          }
          return;
        }
        const fallback = await fetch("/api/admin/chat?summary=1", { cache: "no-store" });
        if (fallback.ok) {
          const d = (await fallback.json()) as { items?: { n: number }[] };
          const unread = (d.items ?? []).reduce((n, i) => n + (i.n || 0), 0);
          if (live) setNavCounts((prev) => ({ ...prev, chatUnread: unread }));
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void check();
    const t = window.setInterval(() => void check(), 25_000);
    return () => { live = false; window.clearInterval(t); };
  }, []);
  const chatUnread = navCounts.chatUnread;
  const navBadge = (href: string): { count: number; pill: string; dot: string; label: string } | null => {
    if (href === "/admin/bookings" && navCounts.bookingsUnassignedSoon > 0) {
      return { count: navCounts.bookingsUnassignedSoon, pill: "bg-[#E53935] text-white", dot: "bg-[#E53935]", label: `${navCounts.bookingsUnassignedSoon} unassigned soon` };
    }
    if (href === "/admin/chat" && navCounts.chatUnread > 0) {
      return { count: navCounts.chatUnread, pill: "bg-[#E53935] text-white", dot: "bg-[#E53935]", label: `${navCounts.chatUnread} unread` };
    }
    if (href === "/admin/cost-approvals" && navCounts.costApprovalsPending > 0) {
      return { count: navCounts.costApprovalsPending, pill: "bg-amber-600 text-white", dot: "bg-amber-500", label: `${navCounts.costApprovalsPending} pending cost approvals` };
    }
    if (href === "/admin/quotations" && navCounts.quotationsWaiting > 0) {
      return { count: navCounts.quotationsWaiting, pill: "bg-[#C96100] text-white", dot: "bg-brand", label: `${navCounts.quotationsWaiting} waiting quotations` };
    }
    return null;
  };
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(window.localStorage.getItem("waydidi-admin-sidebar") === "collapsed");
  }, []);
  // Dark mode for the admin only: a class on <html> (so dialogs and sheets follow),
  // remembered on this device, starting from the system setting.
  const [dark, setDark] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem("waydidi-admin-theme"); } catch { /* storage blocked */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDark(saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("admin-dark", dark);
    return () => document.documentElement.classList.remove("admin-dark");
  }, [dark]);
  function setTheme(next: boolean) {
    try { window.localStorage.setItem("waydidi-admin-theme", next ? "dark" : "light"); } catch { /* storage blocked */ }
    setDark(next);
  }
  function toggleDark() { setTheme(!dark); }
  // The Profile page's Light/Dark switch asks through an event; every change is announced back.
  useEffect(() => {
    const onSet = (e: Event) => setTheme((e as CustomEvent<boolean>).detail);
    window.addEventListener("waydidi:set-theme", onSet);
    return () => window.removeEventListener("waydidi:set-theme", onSet);
  }, []);
  useEffect(() => { window.dispatchEvent(new CustomEvent("waydidi:theme", { detail: dark })); }, [dark]);
  function toggleSidebar() {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem("waydidi-admin-sidebar", next ? "collapsed" : "expanded");
      return next;
    });
  }
  const isOpen = (g: NavGroup) => openGroups[g.href] ?? groupActive(g, pathname, tab);
  const active = tabs.find((t) => isActive(pathname, t.href)) ?? tabs[0];
  const title = pathname.startsWith("/admin/reports") ? "Reports" : isFinancialsPath(pathname) ? "Financials" : pathname.startsWith("/admin/settings") ? "Settings" : pathname === "/admin/gifts" ? "Tier gifts" : pathname.startsWith("/admin/gifts/mystery") ? "Mystery gifts" : pathname.startsWith("/admin/journeys") ? "Journey details" : pathname.startsWith("/admin/calendar") ? "Calendar" : active.title;
  return (
    <div className="flex min-h-screen bg-[#F4F5F7] text-night admin-root">
      <aside className={`sticky top-0 z-40 hidden h-screen shrink-0 flex-col border-r border-slate-200/80 bg-[#FBFBFC] transition-[width] duration-300 md:flex ${collapsed ? "w-[76px]" : "w-[272px]"}`}>
        <div className={`flex h-[72px] items-center border-b border-slate-200/70 ${collapsed ? "justify-center px-2" : "justify-between px-5"}`}>
          {collapsed ? <WaydidiMark className="admin-logo size-[37px] text-brand" /> : <WaydidiLogo className="admin-logo h-[46px] w-auto text-brand" />}
          {!collapsed && <button onClick={toggleSidebar} aria-label="Collapse sidebar" title="Collapse sidebar" className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-night"><ChevronLeft size={16} /></button>}
        </div>
        {collapsed && <button onClick={toggleSidebar} aria-label="Expand sidebar" title="Expand sidebar" className="mx-auto mt-3 grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-night"><ChevronRight size={16} /></button>}
        <nav aria-label="Admin sections" className="flex-1 overflow-y-auto px-3 py-4">
          {SECTIONS.map(section=>({...section,items:section.items.filter(item=>allowedStaffRoute(role,item.href.split("?")[0],"GET"))})).filter(section=>section.items.length).map((section, si) => <div key={si} className={si ? "mt-5" : ""}>
            {section.title && !collapsed && <p className="mb-1.5 px-3 text-[14px] font-semibold text-slate-800">{section.title}</p>}
            {section.title && collapsed && <div className="mx-3 mb-2 border-t border-slate-200" />}
            <ul className="grid gap-0.5">
              {section.items.map((g) => {
                const Icon = g.icon ?? BookOpen;
                const on = groupActive(g, pathname, tab);
                const itemBadge = navBadge(g.href);
                const row = `flex h-10 w-full items-center gap-3 rounded-[10px] px-3 text-[15px] transition-colors ${on ? "bg-brand-tint font-semibold text-brand-darker" : "text-slate-700 hover:bg-slate-100/80 hover:text-night"} ${collapsed ? "justify-center" : ""}`;
                if (!g.children || collapsed) return <li key={g.href}><Link href={g.children ? g.children[0].href : g.href} prefetch aria-current={on ? "page" : undefined} title={g.label} className={row}><span className="relative shrink-0"><Icon size={18} strokeWidth={on ? 2.4 : 1.9} />{collapsed && itemBadge && <span className={`absolute -right-1 -top-1 size-2.5 rounded-full ${itemBadge.dot} ring-2 ring-white`} aria-hidden="true" />}</span>{!collapsed && <span className="flex-1 truncate">{g.label}</span>}
                  {!collapsed && itemBadge && <span className={`ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11.5px] font-bold leading-none tabular-nums ${itemBadge.pill}`} aria-label={itemBadge.label}>{capCount(itemBadge.count)}</span>}</Link></li>;
                const open = isOpen(g);
                const id = `nav-${g.href.replaceAll("/", "-")}`;
                return <li key={g.href}>
                  <button type="button" onClick={() => setOpenGroups((o) => ({ ...o, [g.href]: !open }))} aria-expanded={open} aria-controls={id} className={row}>
                    <Icon size={18} strokeWidth={on ? 2.4 : 1.9} className="shrink-0" />
                    <span className="flex-1 truncate text-left">{g.label}</span>
                    {itemBadge && <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11.5px] font-bold leading-none tabular-nums ${itemBadge.pill}`} aria-label={itemBadge.label}>{capCount(itemBadge.count)}</span>}
                    <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  <ul id={id} hidden={!open} className="relative mb-1 ml-[21px] mt-0.5 grid gap-0.5 border-l border-slate-200 pl-3">
                    {g.children.map((c) => { const cOn = linkActive(c, pathname, tab); return <li key={c.href}>
                      <Link href={c.href} prefetch aria-current={cOn ? "page" : undefined} className={`flex h-9 items-center rounded-lg px-3 text-[14.5px] ${cOn ? "font-semibold text-night" : "text-slate-600 hover:text-night"}`}>{cOn && <span className="-ml-[19px] mr-3 h-5 w-[3px] rounded-full bg-brand" aria-hidden="true" />}{c.label}</Link>
                    </li>; })}
                  </ul>
                </li>;
              })}
            </ul>
          </div>)}
        </nav>
        <div className={`flex items-center gap-1 border-t border-slate-200/70 p-3 ${collapsed ? "flex-col" : ""}`}>
          <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))} title="Settings" className={`flex h-10 min-w-0 flex-1 items-center gap-3 rounded-[10px] px-3 text-[15px] ${collapsed ? "w-full justify-center" : ""} ${pathname.startsWith("/admin/settings") ? "bg-brand-tint font-semibold text-brand-darker" : "text-slate-700 hover:bg-slate-100/80"}`}><Settings size={18} className="shrink-0" />{!collapsed && "Settings"}</button>
          <button type="button" onClick={toggleDark} aria-pressed={dark} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"} className="grid size-10 shrink-0 place-items-center rounded-[10px] text-slate-700 hover:bg-slate-100/80"><Contrast size={18} aria-hidden="true" /></button>
        </div>
      </aside>
      <div className="min-w-0 flex-1 overflow-x-clip">
        <header className="relative z-30 flex h-[72px] items-center gap-4 border-b border-slate-200/70 bg-white/95 px-4 backdrop-blur sm:px-8">
          {/* Phones: the logo sits where desktop has the sidebar, followed by the page name: [logo] | Bookings. */}
          <div className="flex min-w-0 flex-1 -translate-y-[2px] items-baseline gap-3 md:hidden">
            {/* The row is aligned on the text baseline, so "Waydidi" and the page name sit on one line. The
                wordmark is as tall as the 20px page name; its letters sit 88/116 down its box, so it moves down by
                the rest (28/116 × 20px). The bird keeps the logo's proportion (157:115) and its bottom sits just
                under the baseline, as in the logo. The row is lifted 2px so the text is centred on the bell. */}
            <Link href="/admin" aria-label="Waydidi admin home" className="flex shrink-0 translate-y-[0.15px] items-baseline gap-[6px] text-brand"><WaydidiMark className="admin-logo size-[28px] translate-y-[3px]" /><WaydidiWordmark className="admin-logo h-[20px] w-auto translate-y-[4.8px]" /></Link>
            <span aria-hidden="true" className="text-[24px] font-light leading-none text-slate-300">|</span>
            <p className="min-w-0 truncate text-[20px] font-semibold tracking-[-.02em] text-night">{title}</p>
          </div>
          <div className="hidden flex-1 md:block"><PageSearch role={role} /></div>
          <div className="flex shrink-0 items-center gap-2">
            <QuickCreateMenu role={role} />
            <NotificationBell />
          </div>
          <SettingsDialog dark={dark} onToggleDark={toggleDark} />
        </header>
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-5 sm:px-8 md:pt-6">
          {/* Areas, Hourly and Seasons have their own page headings, so "Fare management" isn't repeated above them. */}
          {!["/admin/pricing", "/admin/hourly", "/admin/seasons", "/admin/bookings"].some((p) => pathname === p || pathname.startsWith(`${p}/`)) && <h1 className="hidden text-[28px] font-semibold tracking-[-.02em] md:block">{title}</h1>}
          {pathname === "/admin/chat" && <Suspense fallback={null}><ChatSectionPicker /></Suspense>}
          {isPartnersPath(pathname) && <nav aria-label="Partner categories" className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {PARTNER_TABS.filter(t => allowedStaffRoute(role, t.href, "GET")).map(t => {
              const selected = pathname === t.href || pathname.startsWith(`${t.href}/`);
              return <Link key={t.href} href={t.href} aria-current={selected ? "page" : undefined} className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors sm:px-4 ${selected ? "bg-brand-tint text-brand-darker" : "text-slate-600 hover:bg-slate-50"}`}>{t.label}</Link>;
            })}
          </nav>}
        </div>
        <section className="admin-page-slot mx-auto min-h-[calc(100vh-72px)] max-w-[1600px] px-0 pb-32 md:pb-8">
          {children}
        </section>
      </div>
      <MobileTabBar pathname={pathname} role={role} chatUnread={chatUnread} />
    </div>
  );
}

// Phone navigation uses the same compact, dark floating surface as DANK Backoffice.
const MOBILE_TABS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/bookings", label: "Bookings", icon: BookOpen },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/chat", label: "Chat", icon: MessageCircle },
  { href: "/admin/profile", label: "Settings", icon: Settings },
];
export function MobileTabBar({ pathname, role, chatUnread }: { pathname: string; role: StaffRole; chatUnread: number }) {
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  const [denied, setDenied] = useState<string | null>(null);
  const deniedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(deniedTimer.current), []);
  const hidden = useScrollHidden(pathname, focused);
  const tapped = pending?.from === pathname ? pending.href : null;
  const item = "relative flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-[5px] rounded-[14px] px-0.5 py-2 text-[clamp(9px,2.5vw,12px)] font-medium leading-[1.4] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#FF8A05]";
  return <nav aria-label="Mobile admin sections"
    onFocusCapture={(event) => setFocused(event.target.matches(":focus-visible"))}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    className={`t-input-wrap ${denied ? "is-error" : ""} fixed bottom-[calc(12px_+_env(safe-area-inset-bottom,0px))] left-1/2 z-50 grid w-[min(560px,calc(100%_-_24px))] grid-cols-5 gap-[3px] rounded-[20px] border border-white/15 bg-[#242424] p-[6px] shadow-[0_8px_30px_#0003] transition-[transform,opacity] duration-300 motion-reduce:transition-none md:hidden`}
    style={{ transform: `translate(-50%,${hidden ? "calc(100% + 48px + env(safe-area-inset-bottom,0px))" : "0"}) scale(.9)`, transformOrigin: "bottom center", opacity: hidden ? 0 : 1, pointerEvents: hidden ? "none" : undefined }}>
    <p role="status" className="t-error-msg pointer-events-none absolute inset-x-0 bottom-full mb-2 text-center">
      {denied && <span className="inline-block rounded-full bg-red-700 px-4 py-2 text-[12px] font-semibold text-white shadow-lg">Your staff role can&apos;t open {denied}</span>}
    </p>
    {MOBILE_TABS.map(({ href, label, icon: Icon }) => {
      const active = tapped ? tapped === href : isActive(pathname, href);
      const allowed = allowedStaffRoute(role, href, "GET");
      return <Link key={href} href={href} prefetch={allowed} data-tab={href} aria-disabled={!allowed || undefined} aria-current={isActive(pathname, href) ? "page" : undefined}
        className={`${item} ${active ? "bg-[#FF8A05] text-white" : "text-[#dddddd] hover:bg-white/10"}`}
        onClick={(event) => {
          if (!allowed) {
            event.preventDefault();
            const target = event.currentTarget;
            target.classList.remove("is-shaking");
            void target.offsetWidth;
            target.classList.add("is-shaking");
            window.setTimeout(() => target.classList.remove("is-shaking"), 300);
            setDenied(label);
            window.clearTimeout(deniedTimer.current);
            deniedTimer.current = window.setTimeout(() => setDenied(null), 3280);
            return;
          }
          setDenied(null);
          if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
            setPending({ href, from: pathname });
        }}>
        <span className="relative">
          <Icon size={21} strokeWidth={active ? 2.4 : 1.9} />
          {href === "/admin/chat" && <span className="t-badge" data-open={chatUnread > 0 ? "true" : "false"} aria-hidden="true">
            <span className="t-badge-dot grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-[#242424]">{chatUnread > 99 ? "99+" : chatUnread || ""}</span>
          </span>}
        </span>
        <span className="w-full truncate text-center">{label}</span>
        {href === "/admin/chat" && chatUnread > 0 && <span className="sr-only">{chatUnread} unread messages</span>}
      </Link>;
    })}
  </nav>;
}
