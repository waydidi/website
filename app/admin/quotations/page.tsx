import { requireWaydidiAdmin } from "@/lib/admin";
import { listQuotations } from "@/lib/modules/quotations";
import { AdminKeyLogin } from "@/components/admin-key-login";

export const dynamic = "force-dynamic";

type QuoteRow = {
  id: string;
  quote_number: string;
  customer_name: string;
  customer_email: string;
  title: string;
  version: number;
  status: string;
  expires_at: string;
  converted_booking_reference: string | null;
  created_at: string;
};

export default async function AdminQuotationsPage() {
  const auth = await requireWaydidiAdmin("/admin/quotations");
  if (!auth.authorized) return <AdminKeyLogin configured={auth.configured} />;
  const quotes = (await listQuotations(50)) as QuoteRow[];
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quotations</h1>
        <p className="mt-1 text-sm text-slate-600">
          Multi-vehicle, multi-leg quotations with immutable version snapshots and direct booking conversion via <code className="rounded bg-slate-100 px-1.5 py-0.5">/api/v1/admin/quotations</code>.
        </p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Quote #</th>
                <th className="py-2 pr-3">Title</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Version</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Expires</th>
                <th className="py-2">Booking</th>
              </tr>
            </thead>
            <tbody>
              {quotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-slate-500">No multi-option quotations created yet.</td>
                </tr>
              ) : (
                quotes.map((q) => (
                  <tr key={q.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono text-xs font-bold">{q.quote_number}</td>
                    <td className="py-2 pr-3 font-medium">{q.title}</td>
                    <td className="py-2 pr-3">{q.customer_name}</td>
                    <td className="py-2 pr-3">v{q.version}</td>
                    <td className="py-2 pr-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{q.status}</span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{q.expires_at.slice(0, 16)}</td>
                    <td className="py-2 font-mono text-xs">{q.converted_booking_reference ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
