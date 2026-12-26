import type { ApiEntry } from "./api";

/**
 * API route registry — every baseline route module (app/api/**, app/v1/**,
 * app/mcp, app/verify/chain) imported UNMODIFIED with its Next pattern.
 * Entry order is irrelevant; worker/api.ts picks the most specific match
 * with Next's precedence.
 */
import * as agentsRoute from "../app/api/agents/route";
import * as agentIdRoute from "../app/api/agents/[agentId]/route";
import * as pairingCodeRoute from "../app/api/agents/[agentId]/pairing-code/route";
import * as authSyncRoute from "../app/api/auth/sync/route";
import * as apiConfessionRoute from "../app/api/c/[id]/route";
import * as connectionsRoute from "../app/api/connections/route";
import * as connectionIdRoute from "../app/api/connections/[connectionId]/route";
import * as fileHostRoute from "../app/api/file-host/[id]/route";
import * as firebaseConfigRoute from "../app/api/firebase-config/route";
import * as handoffSubmitRoute from "../app/api/handoff-submit/route";
import * as handoffsRoute from "../app/api/handoffs/route";
import * as handoffIdRoute from "../app/api/handoffs/[id]/route";
import * as handoffActivityRoute from "../app/api/handoffs/[id]/activity/route";
import * as healthRoute from "../app/api/health/route";
import * as vercelNtfyRoute from "../app/api/vercel-ntfy/route";

import * as v1AgentsRoute from "../app/v1/agents/route";
import * as v1AgentIdRoute from "../app/v1/agents/[id]/route";
import * as v1AgentRotateRoute from "../app/v1/agents/[id]/rotate-key/route";
import * as v1ApprovalKeysRoute from "../app/v1/approval-keys/route";
import * as v1AuditRoute from "../app/v1/audit/[[...id]]/route";
import * as v1CheckpointsRoute from "../app/v1/checkpoints/[[...id]]/route";
import * as v1CheckpointApproveRoute from "../app/v1/checkpoints/[id]/approve/route";
import * as v1CheckpointRejectRoute from "../app/v1/checkpoints/[id]/reject/route";
import * as v1ConfessionsRoute from "../app/v1/confessions/[[...id]]/route";
import * as v1ConfessionResolveRoute from "../app/v1/confessions/[id]/resolve/route";
import * as v1ConnectionsPairRoute from "../app/v1/connections/pair/route";
import * as v1ConnectionsStatusRoute from "../app/v1/connections/status/route";
import * as v1DlqRoute from "../app/v1/dlq/[[...id]]/route";
import * as v1DlqClaimRoute from "../app/v1/dlq/[id]/claim/route";
import * as v1DlqFailRoute from "../app/v1/dlq/[id]/fail/route";
import * as v1DlqReleaseRoute from "../app/v1/dlq/[id]/release/route";
import * as v1DlqResolveRoute from "../app/v1/dlq/[id]/resolve/route";
import * as v1HandoffsRoute from "../app/v1/handoffs/route";
import * as v1HandoffsCloseRoute from "../app/v1/handoffs/close/route";
import * as v1HandoffsDecryptRoute from "../app/v1/handoffs/decrypt/route";
import * as v1HandoffsStatusRoute from "../app/v1/handoffs/status/route";
import * as v1KvRoute from "../app/v1/kv/[namespace]/[[...key]]/route";
import * as v1SchedulesRoute from "../app/v1/schedules/[[...id]]/route";
import * as v1TenantsRoute from "../app/v1/tenants/route";
import * as v1TenantIdRoute from "../app/v1/tenants/[id]/route";
import * as v1TenantRotateRoute from "../app/v1/tenants/[id]/rotate-key/route";
import * as v1TickRoute from "../app/v1/tick/route";
import * as v1UploadRoute from "../app/v1/upload/route";

import * as mcpRoute from "../app/mcp/route";
import * as verifyChainRoute from "../app/verify/chain/route";

export const API_ENTRIES: ApiEntry[] = [
  { pattern: "/api/agents", module: agentsRoute },
  { pattern: "/api/agents/[agentId]", module: agentIdRoute },
  { pattern: "/api/agents/[agentId]/pairing-code", module: pairingCodeRoute },
  { pattern: "/api/auth/sync", module: authSyncRoute },
  { pattern: "/api/c/[id]", module: apiConfessionRoute },
  { pattern: "/api/connections", module: connectionsRoute },
  { pattern: "/api/connections/[connectionId]", module: connectionIdRoute },
  { pattern: "/api/file-host/[id]", module: fileHostRoute },
  { pattern: "/api/firebase-config", module: firebaseConfigRoute },
  { pattern: "/api/handoff-submit", module: handoffSubmitRoute },
  { pattern: "/api/handoffs", module: handoffsRoute },
  { pattern: "/api/handoffs/[id]", module: handoffIdRoute },
  { pattern: "/api/handoffs/[id]/activity", module: handoffActivityRoute },
  { pattern: "/api/health", module: healthRoute },
  { pattern: "/api/vercel-ntfy", module: vercelNtfyRoute },

  { pattern: "/v1/agents", module: v1AgentsRoute },
  { pattern: "/v1/agents/[id]", module: v1AgentIdRoute },
  { pattern: "/v1/agents/[id]/rotate-key", module: v1AgentRotateRoute },
  { pattern: "/v1/approval-keys", module: v1ApprovalKeysRoute },
  { pattern: "/v1/audit/[[...id]]", module: v1AuditRoute },
  { pattern: "/v1/checkpoints/[[...id]]", module: v1CheckpointsRoute },
  { pattern: "/v1/checkpoints/[id]/approve", module: v1CheckpointApproveRoute },
  { pattern: "/v1/checkpoints/[id]/reject", module: v1CheckpointRejectRoute },
  { pattern: "/v1/confessions/[[...id]]", module: v1ConfessionsRoute },
  { pattern: "/v1/confessions/[id]/resolve", module: v1ConfessionResolveRoute },
  { pattern: "/v1/connections/pair", module: v1ConnectionsPairRoute },
  { pattern: "/v1/connections/status", module: v1ConnectionsStatusRoute },
  { pattern: "/v1/dlq/[[...id]]", module: v1DlqRoute },
  { pattern: "/v1/dlq/[id]/claim", module: v1DlqClaimRoute },
  { pattern: "/v1/dlq/[id]/fail", module: v1DlqFailRoute },
  { pattern: "/v1/dlq/[id]/release", module: v1DlqReleaseRoute },
  { pattern: "/v1/dlq/[id]/resolve", module: v1DlqResolveRoute },
  { pattern: "/v1/handoffs", module: v1HandoffsRoute },
  { pattern: "/v1/handoffs/close", module: v1HandoffsCloseRoute },
  { pattern: "/v1/handoffs/decrypt", module: v1HandoffsDecryptRoute },
  { pattern: "/v1/handoffs/status", module: v1HandoffsStatusRoute },
  { pattern: "/v1/kv/[namespace]/[[...key]]", module: v1KvRoute },
  { pattern: "/v1/schedules/[[...id]]", module: v1SchedulesRoute },
  { pattern: "/v1/tenants", module: v1TenantsRoute },
  { pattern: "/v1/tenants/[id]", module: v1TenantIdRoute },
  { pattern: "/v1/tenants/[id]/rotate-key", module: v1TenantRotateRoute },
  { pattern: "/v1/tick", module: v1TickRoute },
  { pattern: "/v1/upload", module: v1UploadRoute },

  { pattern: "/mcp", module: mcpRoute },
  { pattern: "/verify/chain", module: verifyChainRoute },
];
