import { FadeArc } from "@/components/loading-ui/fade-arc";

export default function AdminLoading() {
  return <div role="status" aria-live="polite" className="px-4 py-6 sm:px-8">
    <p className="inline-flex items-center gap-2 text-sm font-medium text-slate-500">
      <FadeArc className="size-5 text-brand" aria-hidden="true" />
      <span>Loading workspace…</span>
    </p>
    <div aria-hidden="true" className="mt-4 space-y-4 motion-safe:animate-pulse">
      <div className="h-12 rounded-xl bg-slate-100" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 rounded-xl bg-slate-100" />)}
      </div>
      <div className="h-64 rounded-xl bg-slate-100" />
    </div>
  </div>;
}
