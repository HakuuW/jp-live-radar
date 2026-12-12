import { HealthStatusCard } from "@/components/health-status-card";

const SLICES = [
  { id: "Slice 0", title: "工程脚手架与 CI 门禁", detail: "Monorepo / Docker Compose / FastAPI Healthcheck / Alembic / GitHub Actions", active: true },
  { id: "Slice 1", title: "歌单解析 + AI 归一化", detail: "Apple Music SSR 解析 + arq 异步 LLM 实体归并", active: false },
  { id: "Slice 2", title: "Airflow + BigQuery + dbt 管线", detail: "每日幂等抓取入湖 + 检索增强去重 + dbt 分层建模与数据测试", active: false },
  { id: "Slice 3", title: "HITL 人工复核 + 邮件提醒", detail: "低置信度原文对照审核台 + Resend 幂等发信与周报", active: false },
  { id: "Slice 4", title: "MCP 服务 + Eval 门禁 + 看板", detail: "受治理 MCP 查询工具 + Golden Set 自动化评测 + Looker Studio", active: false },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-8 px-6 py-12">
      <header className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
          JP Live Radar · Slice 0 Scaffold
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          日本演唱会 AI 情报追踪平台
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Deterministic first, LLM where ambiguity lives.
        </p>
      </header>

      <HealthStatusCard />

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Implementation Roadmap
        </h2>
        <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
          {SLICES.map((slice) => (
            <li key={slice.id} className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  <span className="mr-2 font-mono text-xs text-zinc-500">{slice.id}</span>
                  {slice.title}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{slice.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  slice.active
                    ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                    : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                }`}
              >
                {slice.active ? "Ready" : "Planned"}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
