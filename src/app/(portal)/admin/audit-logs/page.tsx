"use client";

import React, { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { Card, PageHeader, SkeletonBlock } from "@/components/ui/primitives";
import { toast } from "sonner";

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/audit-logs")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Access denied");
        setLogs(j.logs || []);
      })
      .catch((err) => {
        setError(err.message);
        toast.error(err.message);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity & Audit Logs"
        subtitle="Immutable append-only operational and financial audit trail (sensitive identity data and tokens scrubbed)"
      />

      {error ? (
        <Card className="p-6 text-sm text-red-600">{error}</Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Latest 200 Audit Events</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Timestamp</th>
                  <th scope="col" className="px-4 py-3 font-medium">Actor</th>
                  <th scope="col" className="px-4 py-3 font-medium">Action</th>
                  <th scope="col" className="px-4 py-3 font-medium">Entity</th>
                  <th scope="col" className="px-4 py-3 font-medium">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-[var(--text-secondary)]">
                      {new Date(l.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{l.actor?.fullName || l.actorRole}</span>
                      <span className="block text-[10px] text-[var(--text-secondary)]">{l.actorRole}</span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{l.action}</td>
                    <td className="px-4 py-2.5 text-[var(--text-secondary)]">{l.entityType}</td>
                    <td className="px-4 py-2.5 max-w-md truncate text-[var(--text-secondary)]">
                      {l.reason ? `${l.reason} • ` : ""}
                      {l.newValues ? JSON.stringify(l.newValues) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
