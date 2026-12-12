"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL, fetchBackendHealth, type HealthResponse } from "@/lib/api";

type LoadState =
  | { kind: "loading" }
  | { kind: "loaded"; data: HealthResponse }
  | { kind: "error"; message: string };

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        ok
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`}
      />
      {label}
    </span>
  );
}

export function HealthStatusCard() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetchBackendHealth()
      .then((data) => {
        if (active) setState({ kind: "loaded", data });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Failed to reach API";
        setState({ kind: "error", message });
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleRefresh = () => {
    setState({ kind: "loading" });
    setRefreshTick((n) => n + 1);
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            System Health
          </h2>
          <p className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
            GET {API_BASE_URL}/api/health
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Refresh
        </button>
      </div>

      <div className="mt-5">
        {state.kind === "loading" && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Checking backend API, PostgreSQL, and Redis...
          </p>
        )}

        {state.kind === "error" && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <p className="font-medium">FastAPI backend unreachable ({state.message})</p>
            <p className="mt-1 text-xs opacity-80">
              Start the API with <code className="font-mono">make backend-dev</code> and retry.
            </p>
          </div>
        )}

        {state.kind === "loaded" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {state.data.service}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  env: {state.data.environment}
                </p>
              </div>
              <StatusPill
                ok={state.data.status === "ok"}
                label={state.data.status === "ok" ? "Healthy" : "Degraded"}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {(["database", "redis"] as const).map((key) => {
                const dep = state.data.dependencies[key];
                const ok = dep.status === "ok";
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium capitalize text-zinc-900 dark:text-zinc-100">
                        {key}
                      </span>
                      <StatusPill ok={ok} label={ok ? "Connected" : "Unavailable"} />
                    </div>
                    <p className="mt-1.5 truncate font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {dep.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
