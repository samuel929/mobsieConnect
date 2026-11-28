import { Redis } from "@upstash/redis";

type MemoryEntry = { expiresAt: number; value: unknown };

declare global {
  // eslint-disable-next-line no-var
  var __mobsieCacheMemory: Map<string, MemoryEntry> | undefined;
  // eslint-disable-next-line no-var
  var __mobsieCacheInflight: Map<string, Promise<unknown>> | undefined;
}

const memory = globalThis.__mobsieCacheMemory ?? new Map<string, MemoryEntry>();
const inflight = globalThis.__mobsieCacheInflight ?? new Map<string, Promise<unknown>>();
globalThis.__mobsieCacheMemory = memory;
globalThis.__mobsieCacheInflight = inflight;

let redis: Redis | null | undefined;

function getRedis() {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

function namespaced(key: string) {
  return `mobsie:cache:v1:${key}`;
}

function pruneMemory() {
  if (memory.size < 2_000) return;
  const now = Date.now();
  for (const [key, entry] of memory) {
    if (entry.expiresAt <= now || memory.size > 1_500) memory.delete(key);
  }
}

export async function getCached<T>(key: string): Promise<T | null> {
  const fullKey = namespaced(key);
  const local = memory.get(fullKey);
  if (local && local.expiresAt > Date.now()) return local.value as T;
  if (local) memory.delete(fullKey);

  const client = getRedis();
  if (!client) return null;
  try {
    const value = await client.get<T>(fullKey);
    return value ?? null;
  } catch {
    return null;
  }
}

export async function setCached<T>(key: string, value: T, ttlSeconds: number) {
  const fullKey = namespaced(key);
  memory.set(fullKey, { value, expiresAt: Date.now() + ttlSeconds * 1_000 });
  pruneMemory();
  const client = getRedis();
  if (!client) return;
  try {
    await client.set(fullKey, value, { ex: ttlSeconds });
  } catch {
    // PostgreSQL remains the source of truth when Redis is unavailable.
  }
}

export async function cached<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
  const hit = await getCached<T>(key);
  if (hit !== null) return hit;

  const fullKey = namespaced(key);
  const active = inflight.get(fullKey) as Promise<T> | undefined;
  if (active) return active;

  const request = loader()
    .then(async (value) => {
      await setCached(key, value, ttlSeconds);
      return value;
    })
    .finally(() => inflight.delete(fullKey));
  inflight.set(fullKey, request);
  return request;
}

/** Cross-instance when Redis is configured; warm-instance fallback otherwise. */
export async function acquireCacheLock(key: string, ttlSeconds: number) {
  const fullKey = namespaced(`lock:${key}`);
  const client = getRedis();
  if (client) {
    try {
      return (await client.set(fullKey, Date.now(), { nx: true, ex: ttlSeconds })) === "OK";
    } catch {
      // Fall through to the local lock.
    }
  }
  const current = memory.get(fullKey);
  if (current && current.expiresAt > Date.now()) return false;
  memory.set(fullKey, { value: true, expiresAt: Date.now() + ttlSeconds * 1_000 });
  return true;
}
