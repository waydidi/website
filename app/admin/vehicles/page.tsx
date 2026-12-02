import { requireWaydidiAdmin } from "@/lib/admin";
import { listVehicles } from "@/lib/modules/suppliers";
import { AdminKeyLogin } from "@/components/admin-key-login";

export const dynamic = "force-dynamic";

type VehicleRow = {
  id: string;
  vehicle_class: string;
  plate_number: string;
  make: string | null;
  model: string | null;
  year: number | null;
  seat_capacity: number;
  luggage_capacity: number;
  insurance_expires_at: string | null;
  status: string;
};

export default async function AdminVehiclesPage() {
  const auth = await requireWaydidiAdmin("/admin/vehicles");
  if (!auth.authorized) return <AdminKeyLogin configured={auth.configured} />;
  const vehicles = (await listVehicles(100)) as VehicleRow[];
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Vehicles Fleet</h1>
        <p className="mt-1 text-sm text-slate-600">
          First-class vehicle registry linked to suppliers and external drivers (<code className="rounded bg-slate-100 px-1.5 py-0.5">/api/v1/admin/vehicles</code>).
        </p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Plate</th>
                <th className="py-2 pr-3">Class</th>
                <th className="py-2 pr-3">Make / Model</th>
                <th className="py-2 pr-3">Capacity</th>
                <th className="py-2 pr-3">Insurance Exp.</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {vehicles.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-slate-500">No vehicles registered yet.</td></tr>
              ) : vehicles.map((v) => (
                <tr key={v.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono font-bold">{v.plate_number}</td>
                  <td className="py-2 pr-3">{v.vehicle_class}</td>
                  <td className="py-2 pr-3">{[v.make, v.model, v.year].filter(Boolean).join(" ") || "—"}</td>
                  <td className="py-2 pr-3">{v.seat_capacity} pax · {v.luggage_capacity} bags</td>
                  <td className="py-2 pr-3 font-mono text-xs">{v.insurance_expires_at ?? "—"}</td>
                  <td className="py-2"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{v.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
