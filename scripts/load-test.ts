import { performance } from "node:perf_hooks";

type Stage = { users: number; seconds: number };
type Sample = { durationMs: number; ok: boolean; status: number; endpoint: string };
type Target = {
  path: string;
  headers?: Record<string, string>;
  bearerTokens?: string[];
  weight: number;
};

const baseUrl = (process.env.PERF_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const timeoutMs = positiveInt(process.env.PERF_REQUEST_TIMEOUT_MS, 10_000);
const maxP95Ms = positiveInt(process.env.PERF_MAX_P95_MS, 1_500);
const maxErrorRate = positiveNumber(process.env.PERF_MAX_ERROR_RATE, 0.01);
const isProduction = !/localhost|127\.0\.0\.1|\.local(?::|$)/i.test(baseUrl);

if (isProduction && process.env.ALLOW_PRODUCTION_LOAD_TEST !== "true") {
  throw new Error(
    "Refusing to load-test a remote environment. Set ALLOW_PRODUCTION_LOAD_TEST=true only after confirming the target and traffic window.",
  );
}

const stages = parseStages(process.env.PERF_STAGES ?? "5x15,20x30,50x30");
const targets = buildTargets();
if (!targets.length) {
  throw new Error(
    "No workload configured. Set PERF_TENANT_ID for public branch reads, PERF_PARENT_TOKEN for parent-app reads, or PERF_ADMIN_COOKIE for dashboard reads.",
  );
}

console.log(`Load test target: ${baseUrl}`);
console.log(`Stages: ${stages.map((stage) => `${stage.users} users/${stage.seconds}s`).join(" -> ")}`);
console.log(`Endpoints: ${targets.map((target) => target.path).join(", ")}`);

const allSamples: Sample[] = [];
for (const stage of stages) {
  const samples = await runStage(stage, targets);
  allSamples.push(...samples);
  printSummary(`${stage.users} concurrent users`, samples);
}

const summary = summarize(allSamples);
console.log("\nOverall");
printSummary("all stages", allSamples);

if (summary.errorRate > maxErrorRate || summary.p95 > maxP95Ms) {
  console.error(
    `Performance thresholds failed (p95 <= ${maxP95Ms}ms, error rate <= ${(maxErrorRate * 100).toFixed(2)}%).`,
  );
  process.exitCode = 1;
} else {
  console.log("Performance thresholds passed.");
}

function buildTargets(): Target[] {
  const configured: Target[] = [];
  const tenantId = process.env.PERF_TENANT_ID?.trim();
  const parentTokens = (process.env.PERF_PARENT_TOKENS ?? process.env.PERF_PARENT_TOKEN ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  const adminCookie = process.env.PERF_ADMIN_COOKIE?.trim();

  if (tenantId) {
    configured.push({
      path: `/api/branches?tenantId=${encodeURIComponent(tenantId)}&limit=50`,
      weight: 2,
    });
  }
  if (parentTokens.length) {
    configured.push({ path: "/api/mobile/feed", bearerTokens: parentTokens, weight: 5 });
    configured.push({ path: "/api/mobile/invoices", bearerTokens: parentTokens, weight: 2 });
    configured.push({ path: "/api/mobile/messages", bearerTokens: parentTokens, weight: 2 });
    configured.push({ path: "/api/mobile/daily-activities", bearerTokens: parentTokens, weight: 1 });
  }
  if (adminCookie) {
    const headers = { Cookie: adminCookie };
    configured.push({ path: "/api/applications/stats", headers, weight: 2 });
    configured.push({ path: "/api/students/stats", headers, weight: 2 });
    configured.push({ path: "/api/parents/stats", headers, weight: 1 });
  }
  return configured;
}

async function runStage(stage: Stage, workload: Target[]) {
  const samples: Sample[] = [];
  const deadline = performance.now() + stage.seconds * 1_000;
  await Promise.all(
    Array.from({ length: stage.users }, (_, workerId) => worker(workerId)),
  );
  return samples;

  async function worker(workerId: number) {
    let iteration = workerId;
    while (performance.now() < deadline) {
      const target = weightedTarget(workload, iteration++);
      samples.push(await request(target, workerId + iteration));
      await delay(50 + Math.floor(Math.random() * 100));
    }
  }
}

async function request(target: Target, sequence: number): Promise<Sample> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();
  try {
    const bearerToken = target.bearerTokens?.[sequence % target.bearerTokens.length];
    const response = await fetch(`${baseUrl}${target.path}`, {
      headers: {
        Accept: "application/json",
        ...target.headers,
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      signal: controller.signal,
    });
    await response.arrayBuffer();
    return {
      durationMs: performance.now() - startedAt,
      ok: response.ok,
      status: response.status,
      endpoint: target.path,
    };
  } catch {
    return {
      durationMs: performance.now() - startedAt,
      ok: false,
      status: 0,
      endpoint: target.path,
    };
  } finally {
    clearTimeout(timer);
  }
}

function summarize(samples: Sample[]) {
  const durations = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
  const failures = samples.filter((sample) => !sample.ok).length;
  return {
    requests: samples.length,
    failures,
    errorRate: samples.length ? failures / samples.length : 1,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    p99: percentile(durations, 0.99),
    max: durations.at(-1) ?? 0,
  };
}

function printSummary(label: string, samples: Sample[]) {
  const result = summarize(samples);
  const statuses = new Map<number, number>();
  for (const sample of samples) statuses.set(sample.status, (statuses.get(sample.status) ?? 0) + 1);
  console.log(
    `${label}: ${result.requests} requests, ${(result.errorRate * 100).toFixed(2)}% errors, ` +
      `p50 ${result.p50.toFixed(0)}ms, p95 ${result.p95.toFixed(0)}ms, ` +
      `p99 ${result.p99.toFixed(0)}ms, max ${result.max.toFixed(0)}ms, ` +
      `statuses ${[...statuses].map(([status, count]) => `${status || "network"}:${count}`).join(" ")}`,
  );
}

function weightedTarget(targets: Target[], value: number) {
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  let cursor = value % total;
  for (const target of targets) {
    cursor -= target.weight;
    if (cursor < 0) return target;
  }
  return targets[0];
}

function parseStages(value: string): Stage[] {
  return value.split(",").map((entry) => {
    const match = entry.trim().match(/^(\d+)x(\d+)$/);
    if (!match) throw new Error(`Invalid PERF_STAGES entry: ${entry}. Use usersxseconds, e.g. 20x30.`);
    const users = Number(match[1]);
    const seconds = Number(match[2]);
    if (users < 1 || users > 1_000 || seconds < 1 || seconds > 3_600) {
      throw new Error(`Unsafe PERF_STAGES entry: ${entry}. Limits are 1-1000 users and 1-3600 seconds.`);
    }
    return { users, seconds };
  });
}

function percentile(sorted: number[], ratio: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
}

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
