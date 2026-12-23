import type { FarmHub } from './farmhub';
export type Env = {
  DB: D1Database;
  FARM: DurableObjectNamespace<FarmHub>;
  ASSETS: Fetcher;
  AUTH_LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> };
};
