"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, Search } from "lucide-react";
import {
  EmptyState,
  GlassCard,
  PageHeader,
  SkeletonBlock,
  TimelineList,
} from "@/components/ui/primitives";
import { notify } from "@/components/ui/feedback";

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [entityFilter, setEntityFilter] = useState("ALL");

  useEffect(() => {
    fetch("/api/admin/audit-logs")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Access denied");
        setLogs(j.logs || []);
      })
      .catch((err) => {
        setError(err.message);
        notify.error("Could not load activity logs", err.message);
      })
      .finally(() => setLoading(false));
  }, []);

  const entities = useMemo(() => {
    const s = new Set<string>();
    logs.forEach((l) => {
      if (l.entityType) s.add(l.entityType);
    });
    return [...s].sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (entityFilter !== "ALL" && l.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        String(l.action || "").toLowerCase().includes(q) ||
        String(l.summary || "").toLowerCase().includes(q) ||
        String(l.entityType || "").toLowerCase().includes(q) ||
        String(l.actor?.fullName || l.actorRole || "").toLowerCase().includes(q)
      );
    });
  }, [logs, entityFilter, query]);

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Append-Only Governance"
        title="Activity & Audit Logs"
        subtitle="Immutable operational and financial audit timeline (sensitive identity numbers and tokens scrubbed automatically)."
      />

      {error ? (
        <GlassCard className="p-6 text-sm text-[var(--danger-ink)]">{error}</GlassCard>
      ) : (
        <div className="space-y-4">
          <GlassCard className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="audit-entity" className="font-medium text-[var(--text-secondary)]">
                Entity:
              </label>
              <select
                id="audit-entity"
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                className="glass-input h-9 px-3 text-xs font-medium"
              >
                <option value="ALL">All Entities</option>
                {entities.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>

            <search className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter audit logs"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search actor, action, or summary..."
                className="glass-input h-9 w-full pl-9 pr-3 text-xs"
              />
            </search>
          </GlassCard>

          <GlassCard>
            {filteredLogs.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-6 w-6" aria-hidden="true" />}
                title="No matching activity logs"
                description="Financial changes, onboarding, settlements, and security actions are recorded here automatically."
              />
            ) : (
              <TimelineList
                items={filteredLogs.map((l) => ({
                  id: l.id,
                  title: l.action.replace(/_/g, " "),
                  subtitle: `${l.actor?.fullName || l.actorRole} (${l.actorRole}) · ${l.entityType}${
                    l.reason ? ` · Reason: ${l.reason}` : ""
                  }`,
                  timestamp: new Date(l.createdAt).toLocaleString("en-IN"),
                  badge: { label: l.entityType, variant: "neutral" },
                  tone: "brand",
                }))}
              />
            )}
          </GlassCard>
        </div>
      )}
    </div>
  );
}
