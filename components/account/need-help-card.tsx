"use client";

import Link from "next/link";
import { ChevronRight, CircleHelp, MessageSquare } from "lucide-react";

export function NeedHelpCard() {
  return (
    <section
      aria-labelledby="need-help-heading"
      className="rounded-2xl border border-slate-200/75 bg-white px-5 py-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-6"
    >
      <h2 id="need-help-heading" className="text-[20px] font-bold tracking-[-.02em] text-plum">
        Need help?
      </h2>
      <div className="mt-3 divide-y divide-slate-200/75">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("waydidi:open-chat"))}
          className="group flex min-h-[52px] w-full cursor-pointer items-center gap-3.5 py-3.5 text-left transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
        >
          <MessageSquare
            size={19}
            className="shrink-0 text-slate-500 transition group-hover:text-brand-deep"
            aria-hidden="true"
          />
          <span className="flex-1 text-[15px] font-semibold text-plum transition group-hover:text-brand-deep">
            Chat with Customer Support
          </span>
          <ChevronRight
            size={19}
            className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-deep"
            aria-hidden="true"
          />
        </button>
        <Link
          href="/faq"
          className="group flex min-h-[52px] w-full items-center gap-3.5 py-3.5 text-left transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
        >
          <CircleHelp
            size={19}
            className="shrink-0 text-slate-500 transition group-hover:text-brand-deep"
            aria-hidden="true"
          />
          <span className="flex-1 text-[15px] font-semibold text-plum transition group-hover:text-brand-deep">
            Frequently Asked Questions
          </span>
          <ChevronRight
            size={19}
            className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-deep"
            aria-hidden="true"
          />
        </Link>
      </div>
    </section>
  );
}
