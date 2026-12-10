import { Pool, type PoolClient, type QueryResult } from 'pg';

export type EnvironmentName =
  | 'development'
  | 'testnet'
  | 'staging-mainnet-readonly'
  | 'production-mainnet';

export interface DatabaseRuntimeContract {
  readonly environment: EnvironmentName;
  readonly migrationDirectory: 'migrations';
  readonly requireTlsInProduction: true;
}

export const databaseRuntimeContract: DatabaseRuntimeContract = {
  environment: 'development',
  migrationDirectory: 'migrations',
  requireTlsInProduction: true,
};

export interface SqlExecutor {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<T>>;
}

let pool: Pool | null = null;

export function requireDatabaseUrl(): string {
  const value = process.env.DATABASE_URL?.trim();
  if (!value) {
    throw new Error('DATABASE_URL is required for AgentPlace durable production data.');
  }
  return value;
}

function databaseSsl(): false | { rejectUnauthorized: boolean } {
  const raw = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (raw === 'true' || raw === 'require') return { rejectUnauthorized: false };
  return false;
}

export function getDatabasePool(): Pool {
  if (pool) return pool;
  pool = new Pool({
    connectionString: requireDatabaseUrl(),
    ssl: databaseSsl(),
    max: Number.parseInt(process.env.DATABASE_POOL_MAX ?? '10', 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'agentplace',
  });
  pool.on('error', (error) => {
    process.stderr.write(
      `${JSON.stringify({ level: 'error', service: 'agentplace-db', message: 'PostgreSQL pool error', error: error.message })}\n`,
    );
  });
  return pool;
}

export async function withDatabaseClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  return withDatabaseClient(async (client) => {
    await client.query('BEGIN');
    try {
      const value = await fn(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

export async function checkDatabase(): Promise<boolean> {
  try {
    const result = await getDatabasePool().query<{ ok: number }>('SELECT 1 AS ok');
    return result.rows[0]?.ok === 1;
  } catch {
    return false;
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

export type RuntimeHeartbeatClass = 'api' | 'worker' | 'scheduler';
export interface RuntimeHeartbeatInput {
  instanceId: string;
  serviceName: string;
  runtimeClass: RuntimeHeartbeatClass;
  version: string;
  milestone: number;
  status?: 'ok' | 'degraded';
  metadata?: Readonly<Record<string, unknown>>;
}

export async function recordRuntimeHeartbeat(input: RuntimeHeartbeatInput): Promise<void> {
  await getDatabasePool().query(
    `INSERT INTO runtime_heartbeat(instance_id,service_name,runtime_class,version,milestone,status,metadata,started_at,last_seen_at)
     VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,now(),now())
     ON CONFLICT(instance_id) DO UPDATE SET service_name=excluded.service_name,runtime_class=excluded.runtime_class,version=excluded.version,milestone=excluded.milestone,status=excluded.status,metadata=excluded.metadata,last_seen_at=now()`,
    [input.instanceId,input.serviceName,input.runtimeClass,input.version,input.milestone,input.status??'ok',JSON.stringify(input.metadata??{})],
  );
}

export interface RuntimeClassReadiness {
  runtimeClass: RuntimeHeartbeatClass;
  status: 'ok' | 'stale' | 'unknown';
  lastSeenAt?: string;
  serviceName?: string;
  version?: string;
  milestone?: number;
}

export async function getRuntimeClassReadiness(runtimeClass: RuntimeHeartbeatClass, maxAgeSeconds = 120): Promise<RuntimeClassReadiness> {
  const result = await getDatabasePool().query<{service_name:string;version:string;milestone:number;last_seen_at:Date;fresh:boolean}>(
    `SELECT service_name,version,milestone,last_seen_at,last_seen_at > now()-($2::text||' seconds')::interval AS fresh
     FROM runtime_heartbeat WHERE runtime_class=$1 ORDER BY last_seen_at DESC LIMIT 1`,
    [runtimeClass,String(Math.max(10,Math.min(3600,maxAgeSeconds)))],
  );
  const row=result.rows[0];
  if(!row)return {runtimeClass,status:'unknown'};
  return {runtimeClass,status:row.fresh?'ok':'stale',lastSeenAt:row.last_seen_at.toISOString(),serviceName:row.service_name,version:row.version,milestone:row.milestone};
}

/** Shared observed cooldown, derived from the R2 invocation ledger. A new
 * successful provider response is evidence of reachability, not a billing probe.
 * Ordering by dispatch time prevents an older in-flight success from clearing
 * a newer failure. No paid health probes are issued. */
export async function getModelProviderCooldown(provider:string,model?:string):Promise<{reason:string;retryAt:string;scope:'provider'|'model'}|null>{
  const reset=process.env.AI_PROVIDER_HEALTH_RESET_AT?.trim();
  const resetAt=reset&&Number.isFinite(Date.parse(reset))&&Date.parse(reset)<=Date.now()?new Date(reset).toISOString():null;
  const result=await getDatabasePool().query<{reason:string;retry_at:Date;scope:'provider'|'model'}>(`
    WITH recent AS (
      SELECT model,error_code,http_status,created_at,finished_at,id FROM model_invocation
      WHERE provider=$1 AND finished_at IS NOT NULL
        AND created_at>=now()-interval '30 minutes' AND ($3::timestamptz IS NULL OR created_at>=$3::timestamptz)
    ), provider_event AS (
      SELECT error_code,finished_at,http_status FROM recent
      WHERE error_code IN ('provider_billing_unavailable','provider_http_401') OR http_status BETWEEN 200 AND 299
      ORDER BY created_at DESC,id DESC LIMIT 1
    ), model_event AS (
      SELECT error_code,finished_at,http_status FROM recent WHERE model=$2
        AND (error_code IN ('provider_http_403','provider_http_404','provider_http_429','provider_timeout','provider_error')
          OR http_status BETWEEN 500 AND 599 OR http_status BETWEEN 200 AND 299)
      ORDER BY created_at DESC,id DESC LIMIT 1
    ), cooldowns AS (
      SELECT error_code AS reason,finished_at+interval '15 minutes' AS retry_at,'provider'::text AS scope FROM provider_event
        WHERE error_code IN ('provider_billing_unavailable','provider_http_401')
      UNION ALL
      SELECT error_code AS reason,finished_at+CASE WHEN error_code IN ('provider_http_403','provider_http_404') THEN interval '10 minutes'
        WHEN error_code='provider_http_429' THEN interval '2 minutes' ELSE interval '45 seconds' END AS retry_at,'model'::text AS scope
        FROM model_event WHERE NOT COALESCE(http_status BETWEEN 200 AND 299,false)
    ) SELECT reason,retry_at,scope FROM cooldowns WHERE retry_at>now() ORDER BY CASE scope WHEN 'provider' THEN 0 ELSE 1 END LIMIT 1`,[provider,model??null,resetAt]);
  const row=result.rows[0];
  return row?{reason:row.reason,retryAt:row.retry_at.toISOString(),scope:row.scope}:null;
}

/** Server-side attribution only. No user-supplied prompt, response or credentials
 * are written to the invocation ledger. An unfinalized row stays pending. */
export function createModelInvocationMeter(context:{ownerUserId:string;service:'api'|'worker';operation:string;inputSource:string;taskId?:string;conversationId?:string;jobId?:string;workerId?:string;taskAttempt?:number}) {
  return {
    checkAvailability: getModelProviderCooldown,
    async start(record:{id:string;provider:string;model:string;operation:string;inputHash:string}):Promise<void>{
      await getDatabasePool().query(`INSERT INTO model_invocation(id,owner_user_id,task_id,conversation_id,job_id,worker_id,operation,service,input_source,task_attempt,provider,model,input_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[record.id,context.ownerUserId,context.taskId??null,context.conversationId??null,context.jobId??null,context.workerId??null,context.operation,context.service,context.inputSource,context.taskAttempt??null,record.provider,record.model,record.inputHash]);
    },
    async finish(record:{id:string;status:string;latencyMs:number;usage:Record<string,unknown>;estimatedCostUsd:number|null;estimateStatus:string;pricing:Record<string,unknown>;errorCode:string|null;requestId:string|null;responseId:string|null;httpStatus:number|null;reportedModel:string|null}):Promise<void>{
      const result=await getDatabasePool().query(`UPDATE model_invocation SET status=$3,latency_ms=$4,usage=$5,estimated_cost_usd=$6,estimate_status=$7,pricing=$8,error_code=$9,request_id=$10,response_id=$11,http_status=$12,reported_model=$13,finished_at=now()
        WHERE id=$1 AND owner_user_id=$2 AND status='pending' RETURNING id`,[record.id,context.ownerUserId,record.status,record.latencyMs,record.usage,record.estimatedCostUsd,record.estimateStatus,record.pricing,record.errorCode,record.requestId,record.responseId,record.httpStatus,record.reportedModel]);
      if(!result.rowCount)throw new Error('MODEL_INVOCATION_FINALIZATION_CONFLICT');
    },
  };
}
