import { requireWaydidiAdmin } from "@/lib/admin";
import { listSupplierCostApprovals } from "@/lib/modules/suppliers";
import { AdminKeyLogin } from "@/components/admin-key-login";

export const dynamic = "force-dynamic";

export default async function AdminCostApprovalsPage() {
  const auth = await requireWaydidiAdmin("/admin/cost-approvals");
  if (!auth.authorized) return <AdminKeyLogin configured={auth.configured} />;
  const items = await listSupplierCostApprovals(50);
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Supplier Cost Approvals</h1>
        <p className="mt-1 text-sm text-slate-600">
          Owner-only financial control: every supplier/driver cost must be approved before LINE dispatch, and any edit invalidates prior approvals.
        </p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Booking</th>
                <th className="py-2 pr-3">Rev</th>
                <th className="py-2 pr-3">Proposed Cost</th>
                <th className="py-2 pr-3">Proposed By</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Approved At</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-slate-500">No supplier cost approvals recorded yet.</td></tr>
              ) : items.map((c) => (
                <tr key={c.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono text-xs font-bold">{c.booking_reference}</td>
                  <td className="py-2 pr-3">r{c.revision}</td>
                  <td className="py-2 pr-3 font-semibold">THB {(c.approved_cost_minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                  <td className="py-2 pr-3">{c.proposed_by_actor_type}</td>
                  <td className="py-2 pr-3"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{c.status}</span></td>
                  <td className="py-2 font-mono text-xs">{c.approved_at ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
