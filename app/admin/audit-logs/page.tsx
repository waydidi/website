import { requireWaydidiAdmin } from "@/lib/admin";
import { listAuditLogs, listSensitiveAccess } from "@/lib/modules/audit";
import { listOwnerLoginHistory } from "@/lib/modules/identity/owner-security";
import { AdminKeyLogin } from "@/components/admin-key-login";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const auth = await requireWaydidiAdmin("/admin/audit-logs");
  if (!auth.authorized) return <AdminKeyLogin configured={auth.configured} />;
  if (auth.user.role !== "owner") {
    return (
      <div className="p-6">
        <h1 className="text-xl font-bold text-slate-900">Owner access required</h1>
        <p className="mt-2 text-sm text-slate-600">Audit logs are restricted to the Owner account.</p>
      </div>
    );
  }
  const [audit, sensitive, logins] = await Promise.all([
    listAuditLogs({ limit: 50 }),
    listSensitiveAccess(30),
    listOwnerLoginHistory(auth.user.id, 30),
  ]);
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Audit Logs &amp; Owner Security History</h1>
        <p className="mt-1 text-sm text-slate-600">Append-only record of Owner logins, sensitive data access, and critical platform actions.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">Recent Owner Login Activity</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Time (UTC)</th>
                <th className="py-2 pr-3">Outcome</th>
                <th className="py-2 pr-3">Account</th>
                <th className="py-2 pr-3">Country</th>
                <th className="py-2">Flag</th>
              </tr>
            </thead>
            <tbody>
              {logins.length === 0 ? (
                <tr><td colSpan={5} className="py-4 text-slate-500">No login events recorded yet.</td></tr>
              ) : logins.map((row) => (
                <tr key={row.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono text-xs">{row.created_at}</td>
                  <td className="py-2 pr-3 font-semibold">{row.outcome}</td>
                  <td className="py-2 pr-3">{row.username_attempted}</td>
                  <td className="py-2 pr-3">{row.country ?? "—"}</td>
                  <td className="py-2">{row.suspicious ? <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Suspicious</span> : "Normal"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">System Audit Trail</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Time (UTC)</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {audit.items.length === 0 ? (
                <tr><td colSpan={5} className="py-4 text-slate-500">No audit entries recorded yet.</td></tr>
              ) : audit.items.map((item) => (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono text-xs">{item.created_at}</td>
                  <td className="py-2 pr-3">{item.actor_type}{item.actor_id ? `:${item.actor_id.slice(0, 8)}` : ""}</td>
                  <td className="py-2 pr-3 font-mono text-xs font-semibold">{item.action}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{item.entity_type}:{item.entity_id}</td>
                  <td className="py-2 font-mono text-xs text-slate-600">{item.metadata_json ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">Sensitive PII Access Log</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Time (UTC)</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Record</th>
                <th className="py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {sensitive.length === 0 ? (
                <tr><td colSpan={4} className="py-4 text-slate-500">No sensitive PII reveals recorded yet.</td></tr>
              ) : sensitive.map((row) => (
                <tr key={row.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono text-xs">{row.created_at}</td>
                  <td className="py-2 pr-3 font-semibold">{row.action}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{row.record_type}:{row.record_id}</td>
                  <td className="py-2 text-slate-600">{row.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
