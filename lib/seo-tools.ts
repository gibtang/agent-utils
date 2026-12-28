/**
 * Tool metadata for the launch surface.
 * Only the shipped tools should appear in public navigation and SEO pages.
 */
export interface ToolSEO {
  slug: string;
  name: string;
  icon: string;
  tagline: string;
  docsUrl: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  subtitle: string;
  whatItDoes: string;
  whyAgentsNeed: string[];
  useCases: { title: string; description: string }[];
  codeExample: { curl: string; python: string; js: string };
  apiEndpoint: string;
  competitors: string[];
  keywords: string[];
  relatedTools: string[];
  /** Optional search-intent FAQ rendered with FAQPage structured data. */
  faq?: { question: string; answer: string }[];
  /** Long-form topical sections rendered before the FAQ (query-family content). */
  deepSections?: {
    heading: string;
    body: string;
    bullets?: string[];
    link?: { href: string; label: string };
  }[];
}

export const tools: ToolSEO[] = [
  {
    slug: 'kv-store',
    name: 'KV Store',
    icon: '🗃️',
    tagline: 'Tenant-isolated key-value storage with CAS, TTL, and namespaces.',
    docsUrl: '/docs/v2',
    metaTitle: 'Key-Value Store API for AI Agents | AgentUtils',
    metaDescription: 'Per-agent key-value storage with compare-and-set, TTL, and namespaces. Persistent agent memory with a single HTTP call.',
    h1: 'Key-Value Store for AI Agent State',
    subtitle: 'Per-agent state. Compare-and-set. No database to run.',
    whatItDoes: 'Give every agent its own namespaced key-value store. Read and write JSON values with optional TTL expiry and compare-and-set (CAS) tokens for safe concurrent updates. State is isolated per agent and per tenant.',
    whyAgentsNeed: [
      'Agents are stateless by default and need durable memory between runs',
      'Long-running agents need checkpointable progress that survives restarts',
      'Concurrent agent invocations corrupt shared state without optimistic locking',
      'Running your own Redis or Postgres for agent memory is infrastructure you should not have to manage',
    ],
    useCases: [
      { title: 'Conversation memory', description: 'Store per-user chat context so an agent picks up exactly where the last turn left off' },
      { title: 'Cursor tracking', description: 'Remember the last-processed event ID so a polling agent never reprocesses or skips work' },
      { title: 'Feature flags & config', description: 'Agents read live config values per namespace without a redeploy or a separate config service' },
      { title: 'Idempotency keys', description: 'Store request fingerprints with TTL so retried agent actions do not double-execute' },
    ],
    codeExample: {
      curl: `curl -X PUT "https://www.agent-utils.com/v1/kv/state/last-seen" \\
  -H "x-agent-id: poller" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "value": { "event_id": "evt_42" },
    "ttl_seconds": 86400
  }'`,
      python: `import requests

resp = requests.put(
    "https://www.agent-utils.com/v1/kv/state/last-seen",
    headers={
        "x-agent-id": "poller",
        "x-api-key": "agutil_agt_…",
        "content-type": "application/json",
    },
    json={
        "value": {"event_id": "evt_42"},
        "ttl_seconds": 86400,
    },
)
assert resp.status_code == 200`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/kv/state/last-seen", {
  method: "PUT",
  headers: {
    "x-agent-id": "poller",
    "x-api-key": "agutil_agt_…",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    value: { event_id: "evt_42" },
    ttl_seconds: 86400,
  }),
});`,
    },
    apiEndpoint: 'PUT /v1/kv/{namespace}/{key}',
    competitors: ['Redis', 'DynamoDB', 'Upstash Redis', 'Vercel KV'],
    keywords: ['key value store api', 'agent state storage', 'kv store for ai agents', 'compare and set api', 'serverless key value store', 'persistent agent memory'],
    relatedTools: ['audit-log', 'checkpoint'],
  },
  {
    slug: 'audit-log',
    name: 'Audit Log',
    icon: '📜',
    tagline: 'Append-only, server-timestamped audit trail for every agent action.',
    docsUrl: '/docs/audit-log',
    metaTitle: 'AI Agent Audit Trail & Immutable Execution Logs | AgentUtils',
    metaDescription: 'An AI agent audit trail with immutable, server-timestamped logging of every agent decision. Tamper-resistant records, approval trails and replay context for debugging, compliance, and incident review.',
    h1: 'AI Agent Audit Trail & Immutable Execution Logs',
    subtitle: 'Tamper-resistant records. Server timestamps. Approval trail and replay context included.',
    whatItDoes: 'This AI agent audit trail gives you immutable logging for AI agent decisions: every entry records what your agent did, when, and why, with a server-applied timestamp and append-only storage. Entries cannot be edited or deleted after the fact, so the audit trail can be replayed during debugging, compliance review, or incident reconstruction. Pair it with checkpoints to capture an approval trail for risky actions.',
    whyAgentsNeed: [
      'Autonomous agents make consequential decisions that customers will ask you to justify after the fact',
      'Client-side or self-reported timestamps are unreliable and tamper-able',
      'Reconstructing an incident from scattered logs across services is painful',
      'SOC 2 / HIPAA / financial controls demand evidence of what an automated system did and when',
    ],
    useCases: [
      { title: 'Decision provenance', description: 'Record each agent decision and rationale so reviewers can explain why an action was taken later' },
      { title: 'Access logging', description: 'Log every time an agent reads or writes sensitive data for compliance evidence' },
      { title: 'Incident reconstruction', description: 'Replay the sequence of agent actions around an outage or bad outcome by time range' },
      { title: 'Cost & usage tracking', description: 'Stamp token spend and model calls per agent run for billing and attribution' },
    ],
    deepSections: [
      {
        heading: 'Decision logging for AI agents',
        body:
          'Every consequential agent action should produce an immutable decision record: what the agent did, the inputs it saw (or a hash of them), the model and prompt version that produced the choice, and the rationale. AgentUtils turns that into a single POST /v1/audit call — entries are append-only, server-timestamped, and chained with SHA-256 hashes, so the decision log cannot be quietly rewritten after the fact.',
        bullets: [
          'Log the decision rationale, not just the action — reviewers ask "why", not only "what".',
          'Stamp model, prompt version, and agent id so every decision is attributable to a specific configuration.',
          'Pair with the human checkpoint so approvals and the decisions they gated live in one trail.',
        ],
        link: { href: '/tools/checkpoint', label: 'Add human approval gates →' },
      },
      {
        heading: 'Deterministic replay of agent decisions',
        body:
          'Because every entry is server-timestamped and append-only, the audit trail replays in exactly the order events happened — the foundation for deterministic replay of AI agent actions during incident review. Filter by time range or request_id, walk the chain from the start of the segment, and reconstruct the full sequence of decisions, approvals, and outcomes without trusting client-side logs.',
        bullets: [
          'Include request_id on entries that belong to one run so a replay cuts exactly at run boundaries.',
          'Replay checkpointed actions against the approval trail to see who authorized what, and when.',
          'Export a segment and verify its chain hash on the public verifier — no API key needed.',
        ],
        link: { href: '/docs/audit-log', label: 'Read the audit log docs →' },
      },
      {
        heading: 'Compliance evidence: SOC 2, HIPAA, and the EU AI Act',
        body:
          'Regulated reviews ask for evidence that an automated system acted, when it acted, and on whose authority. Immutable logging for AI agent decisions supplies that evidence by default: server-applied timestamps, append-only storage, approval trails for human-gated actions, and a tamper-evident hash chain you can put in front of an auditor.',
        bullets: [
          'Entries stay queryable per agent, action, and time range for retention and audit sampling.',
          'The embeddable audit badge lets you publish a verified-trail statement on your own site.',
          'Human-oversight evidence pairs with Checkpoint for EU AI Act human-oversight workflows.',
        ],
        link: { href: '/verify', label: 'Verify an audit segment — free, no key →' },
      },
    ],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/audit \\
  -H "x-agent-id: support-bot" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "action": "refund.issued",
    "metadata": { "order_id": "ord_9", "amount": 4999 }
  }'`,
      python: `import requests

resp = requests.post(
    "https://www.agent-utils.com/v1/audit",
    headers={
        "x-agent-id": "support-bot",
        "x-api-key": "agutil_agt_…",
        "content-type": "application/json",
    },
    json={
        "action": "refund.issued",
        "metadata": {"order_id": "ord_9", "amount": 4999},
    },
)
event_id = resp.json()["data"]["id"]`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/audit", {
  method: "POST",
  headers: {
    "x-agent-id": "support-bot",
    "x-api-key": "agutil_agt_…",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    action: "refund.issued",
    metadata: { order_id: "ord_9", amount: 4999 },
  }),
});`,
    },
    apiEndpoint: 'POST /v1/audit',
    competitors: ['AWS CloudTrail', 'Datadog Audit Logs', 'Splunk'],
    keywords: ['audit log api', 'ai agent audit trail', 'ai agent audit logs', 'immutable logging for ai agent decisions', 'immutable execution logs', 'immutable event log', 'deterministic replay ai agents', 'tamper-resistant agent logging', 'approval trail', 'compliance logging for ai', 'append only audit log', 'ai agent observability'],
    relatedTools: ['checkpoint', 'dlq'],
    faq: [
      {
        question: 'Are the AI agent audit logs immutable?',
        answer:
          'Yes. AgentUtils audit logs are append-only: once an entry is written with a server-applied timestamp it cannot be edited or deleted through the API. Each log becomes part of a durable audit trail you can replay during debugging, compliance review, or incident reconstruction.',
      },
      {
        question: 'How does deterministic replay of AI agent actions work?',
        answer:
          'Every audit entry records the action, its metadata, and a server timestamp, so the exact sequence of agent decisions can be replayed in order during incident review. Because entries are immutable and server-timestamped, the replay reflects what actually happened rather than what client-side logs claim happened.',
      },
      {
        question: 'Is this compliance-grade evidence logging for AI agents?',
        answer:
          'AgentUtils audit logs provide immutable, tamper-resistant records with server-applied timestamps and approval trails, which is the evidence format SOC 2, HIPAA, and financial-controls reviews ask for when they want proof of what an automated system did and when.',
      },
      {
        question: 'What is an AI agent audit trail?',
        answer:
          'An audit trail is an append-only log of every action and decision an AI agent takes — what it did, when, and with what context. AgentUtils exposes it as a single POST /v1/audit call with immutable storage, so autonomous agents leave evidence reviewers can trust.',
      },
    ],
  },
  {
    slug: 'dlq',
    name: 'Dead Letter Queue',
    icon: '📬',
    tagline: 'Catch, inspect, and retry failed agent tasks.',
    docsUrl: '/docs/v2',
    metaTitle: 'Dead Letter Queue API for AI Agents | AgentUtils',
    metaDescription: 'Capture failed agent tasks, inspect error payloads, and retry via webhook. One API call to set up error handling for any AI agent workflow.',
    h1: 'Dead Letter Queue for AI Agents',
    subtitle: 'Catch failed tasks. Inspect payloads. Retry with one click.',
    whatItDoes: 'When an agent task fails, catch the error payload and original input in a dead letter queue. Inspect failures, debug payloads, and retry.',
    whyAgentsNeed: [
      'Agents fail silently and do not have built-in error handling or retry mechanisms',
      'Debugging agent failures requires the original input and the error context',
      'Retrying failed tasks means re-running the entire pipeline from scratch',
      'Most agent frameworks have no persistent error store between invocations',
    ],
    useCases: [
      { title: 'API call failures', description: 'Agent calls an external API that returns 500 and captures the request plus error for retry' },
      { title: 'Data validation errors', description: 'Agent output fails downstream validation and is saved for human review' },
      { title: 'Timeout recovery', description: 'Long-running agent task times out and partial state is captured for resumption' },
      { title: 'Multi-step pipeline failures', description: 'Step 3 of 5 fails and the exact input plus error is captured for targeted retry' },
    ],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/dlq \\
  -H "x-agent-id: data-pipeline" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "payload": {"fileId": "abc123", "rows": 5000},
    "error": "Column count mismatch: expected 12, got 15"
  }'`,
      python: `import requests

resp = requests.post(
    "https://www.agent-utils.com/v1/dlq",
    headers={
        "x-agent-id": "data-pipeline",
        "x-api-key": "agutil_agt_…",
        "content-type": "application/json",
    },
    json={
        "payload": {"fileId": "abc123", "rows": 5000},
        "error": "Column count mismatch: expected 12, got 15",
    },
)
dlq_id = resp.json()["data"]["id"]`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/dlq", {
  method: "POST",
  headers: {
    "x-agent-id": "data-pipeline",
    "x-api-key": "agutil_agt_…",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    payload: { fileId: "abc123", rows: 5000 },
    error: "Column count mismatch: expected 12, got 15",
  }),
});`,
    },
    apiEndpoint: 'POST /v1/dlq',
    competitors: ['AWS SQS DLQ', 'RabbitMQ Dead Letter', 'Apache Kafka DLQ'],
    keywords: ['dead letter queue API', 'agent error handling', 'failed task recovery', 'agent retry mechanism', 'dead letter queue for AI', 'error queue for agents'],
    relatedTools: ['checkpoint', 'kv-store'],
  },
  {
    slug: 'checkpoint',
    name: 'Human-in-the-Loop',
    icon: '👤',
    tagline: 'Pause agents until humans approve.',
    docsUrl: '/docs/v2',
    metaTitle: 'Checkpoint & Approval Gate API for AI Agents | AgentUtils',
    metaDescription: 'Pause any AI agent and wait for human approval before continuing. A human approves or rejects each proposed action, and the agent resumes safely — with an audit trail and retries for failed callbacks.',
    h1: 'Human-in-the-Loop Approval for AI Agents',
    subtitle: 'Pause agents. Let humans decide. Resume on approval.',
    whatItDoes: 'Create a checkpoint that pauses your agent mid-task. A human reviews the proposed action, approves or rejects it, and the agent resumes or stops.',
    whyAgentsNeed: [
      'Autonomous agents can take irreversible actions',
      'Regulatory compliance requires human oversight for high-stakes decisions',
      'Agent confidence is probabilistic and some decisions need human verification',
      'Production deployments need guardrails before agents interact with real users',
    ],
    useCases: [
      { title: 'Financial transactions', description: 'Agent wants to execute a transfer and pauses for human approval of amount and recipient' },
      { title: 'Content publishing', description: 'Agent drafted a blog post and pauses for editorial review before publishing' },
      { title: 'Data deletion', description: 'Agent identified records to delete and pauses for human to confirm which ones' },
      { title: 'Email sending', description: 'Agent composed an email to a customer and pauses for manager approval' },
    ],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/checkpoints \\
  -H "x-agent-id: finance-bot" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "title": "Approve wire transfer?",
    "callback_url": "https://your-server.com/resume",
    "timeout_action": "auto_reject",
    "expires_in_seconds": 3600
  }'`,
      python: `import requests

resp = requests.post(
    "https://www.agent-utils.com/v1/checkpoints",
    headers={
        "x-agent-id": "finance-bot",
        "x-api-key": "agutil_agt_…",
        "content-type": "application/json",
    },
    json={
        "title": "Approve wire transfer?",
        "callback_url": "https://your-server.com/resume",
        "timeout_action": "auto_reject",
        "expires_in_seconds": 3600,
    },
)
checkpoint_id = resp.json()["data"]["id"]`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/checkpoints", {
  method: "POST",
  headers: {
    "x-agent-id": "finance-bot",
    "x-api-key": "agutil_agt_…",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    title: "Approve wire transfer?",
    callback_url: "https://your-server.com/resume",
    timeout_action: "auto_reject",
    expires_in_seconds: 3600,
  }),
});
const { data } = await res.json();`,
    },
    apiEndpoint: 'POST /v1/checkpoints',
    competitors: ['LangGraph Human-in-the-Loop', 'Inkeep', 'Humanloop'],
    keywords: ['human in the loop api', 'agent approval workflow', 'agent approval gate', 'ai agent guardrails', 'safe agent actions', 'human oversight for ai', 'agent pause resume', 'human approval for agents'],
    relatedTools: ['dlq', 'audit-log'],
  },
  {
    slug: 'confession',
    name: 'Agent Confession',
    icon: '🧭',
    tagline: 'Let cloud agents report uncertainty and get human steering.',
    docsUrl: '/docs/confessions',
    metaTitle: 'Agent Confession API for Cloud-Agent Steering | AgentUtils',
    metaDescription: 'Give cloud agents a secure human steering loop: confess uncertainty, collect guidance, and resume safely.',
    h1: 'Cloud-Agent Steering with Confessions',
    subtitle: 'Your agent can ask for help before it guesses wrong.',
    whatItDoes: 'An agent reports its uncertainty with structured concerns and context. A tenant reviewer resolves it with continue, pivot, or abort guidance, and the agent polls to resume.',
    whyAgentsNeed: ['Cloud agents cannot surface uncertainty to a nearby human', 'Long-running work needs a stateful review round-trip', 'Human judgment can prevent expensive loops and unsafe guesses'],
    useCases: [{ title: 'Ambiguous refactor', description: 'Ask a maintainer which of several code patterns is canonical' }, { title: 'Risk escalation', description: 'Pause or redirect an uncertain production workflow before it causes harm' }],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/confessions \\
  -H "x-agent-id: worker" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "title":"Which migration should we ship?",
    "summary":"Both schemas are active; I need a reviewer decision.",
    "urgency":"high",
    "callback_url":"https://your-app.example/confessions/resolved"
  }'`,
      python: `import requests

resp = requests.post(
    "https://www.agent-utils.com/v1/confessions",
    headers={"x-agent-id": "worker", "x-api-key": "agutil_agt_…"},
    json={
        "title": "Which migration should we ship?",
        "summary": "Both schemas are active; I need a reviewer decision.",
        "urgency": "high",
        "callback_url": "https://your-app.example/confessions/resolved",
    },
)
review_url = resp.json()["data"]["review_url"]`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/confessions", {
  method: "POST",
  headers: { "x-agent-id": "worker", "x-api-key": "agutil_agt_…", "content-type": "application/json" },
  body: JSON.stringify({
    title: "Which migration should we ship?",
    summary: "Both schemas are active; I need a reviewer decision.",
    urgency: "high",
    callback_url: "https://your-app.example/confessions/resolved",
  }),
});
const { data } = await res.json();
console.log(data.review_url);`,
    },
    apiEndpoint: 'POST /v1/confessions',
    competitors: ['Custom internal agent orchestration'],
    keywords: ['agent confession api', 'cloud agent steering', 'human guidance for agents', 'agent uncertainty reporting'],
    relatedTools: ['checkpoint', 'dlq', 'audit-log'],
  },
  {
    slug: 'scheduler',
    name: 'Scheduler',
    icon: '⏱️',
    tagline: 'Queue one-off callbacks with fixed retries and optional DLQ fallback.',
    docsUrl: '/docs/v2',
    metaTitle: 'AI Agent Scheduler API | Delayed Callbacks & Retries | AgentUtils',
    metaDescription: 'Schedule one-off callbacks for AI agents with delayed execution, fixed retries, and optional dead-letter fallback. One HTTP API for deferred workflows.',
    h1: 'Scheduler API for AI Agents',
    subtitle: 'Defer a callback, retry on failure, and keep workflows moving.',
    whatItDoes: 'Create a one-off scheduled callback for a future time. If delivery fails, the scheduler retries on a fixed cadence and can cascade to the dead letter queue.',
    whyAgentsNeed: [
      'Agents often need to defer follow-up work until a future time or external event',
      'Long-running workflows should not require a worker process to stay alive forever',
      'Deferred callbacks need retries and failure handling, not just a best-effort timeout',
      'Rolling your own scheduling stack adds infrastructure that the agent does not need',
    ],
    useCases: [
      { title: 'Delayed follow-up', description: 'Schedule a reminder or status check without keeping a worker process alive' },
      { title: 'Callback handoff', description: 'Trigger a webhook at a precise time and continue the workflow later' },
      { title: 'Retry orchestration', description: 'Retry a failed delivery before escalating to a DLQ or manual review' },
      { title: 'Workflow checkpoints', description: 'Wake a paused agent step when the next action becomes due' },
    ],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/schedules \\
  -H "x-agent-id: worker-1" -H "x-api-key: agutil_agt_…" \\
  -H "content-type: application/json" \\
  -d '{
    "callback_url": "https://your-app.com/hooks/retry",
    "callback_payload": { "job_id": "job_42", "attempt": 1 },
    "fire_at": "2026-07-01T00:00:00Z",
    "dlq_on_failure": true
  }'`,
      python: `import requests

resp = requests.post(
    "https://www.agent-utils.com/v1/schedules",
    headers={
        "x-agent-id": "worker-1",
        "x-api-key": "agutil_agt_…",
        "content-type": "application/json",
    },
    json={
        "callback_url": "https://your-app.com/hooks/retry",
        "callback_payload": {"job_id": "job_42", "attempt": 1},
        "fire_at": "2026-07-01T00:00:00Z",
        "dlq_on_failure": True,
    },
)
schedule_id = resp.json()["data"]["id"]`,
      js: `const res = await fetch("https://www.agent-utils.com/v1/schedules", {
  method: "POST",
  headers: {
    "x-agent-id": "worker-1",
    "x-api-key": "agutil_agt_…",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    callback_url: "https://your-app.com/hooks/retry",
    callback_payload: { job_id: "job_42", attempt: 1 },
    fire_at: "2026-07-01T00:00:00Z",
    dlq_on_failure: true,
  }),
});
const { data } = await res.json();`,
    },
    apiEndpoint: 'POST /v1/schedules',
    competitors: ['AWS EventBridge Scheduler', 'Cloudflare Cron Triggers', 'Temporal', 'Zapier Delay'],
    keywords: ['scheduler api', 'delayed callback api', 'agent scheduling api', 'workflow scheduler', 'deferred webhook api', 'retry callback api'],
    relatedTools: ['checkpoint', 'dlq', 'kv-store'],
  },
  {
    slug: 'image-upload',
    name: 'Image Upload',
    icon: '🖼️',
    tagline: 'Upload images and get a hosted URL in one call.',
    docsUrl: '/docs/image-upload',
    metaTitle: 'Image Upload API for AI Agents | Hosted URLs | AgentUtils',
    metaDescription: 'Upload screenshots, generated images, or user media and receive a durable hosted URL in one API call. No SDK or storage setup.',
    h1: 'Image Upload for AI Agents',
    subtitle: 'One upload. One URL. Simple handoff.',
    whatItDoes: 'Upload an image and receive a durable hosted URL that an agent can pass to downstream tools or humans.',
    whyAgentsNeed: [
      'Agents that generate or capture images need a place to store them between steps',
      'Durable URLs are easier to hand off than raw file blobs',
      'Keeping image storage behind one API keeps the agent workflow simple',
    ],
    useCases: [
      { title: 'Generated image handoff', description: 'Upload model outputs and pass a hosted URL to the next agent step' },
      { title: 'Screenshot sharing', description: 'Store screenshots and send a durable link in a report or message' },
      { title: 'User media handoff', description: 'Persist user-provided images for later processing without local storage' },
      { title: 'Pipeline outputs', description: 'Pass hosted image URLs between services and human reviewers' },
    ],
    codeExample: {
      curl: `curl -X POST https://www.agent-utils.com/v1/upload \\
  -H "x-agent-id: worker-1" -H "x-api-key: agutil_agt_\u2026" \\
  -F "file=@screenshot.png" \\
  -F "retentionHours=24"`,
      python: `import requests

with open("screenshot.png", "rb") as f:
    resp = requests.post(
        "https://www.agent-utils.com/v1/upload",
        headers={
            "x-agent-id": "worker-1",
            "x-api-key": "agutil_agt_\u2026",
        },
        files={"file": f},
        data={"retentionHours": 24},
    )
image_url = resp.json()["data"]["url"]`,
      js: `const form = new FormData();
form.append("file", fs.createReadStream("screenshot.png"));
form.append("retentionHours", "24");

const res = await fetch("https://www.agent-utils.com/v1/upload", {
  method: "POST",
  headers: {
    "x-agent-id": "worker-1",
    "x-api-key": "agutil_agt_\u2026",
  },
  body: form,
});
const { data } = await res.json();
console.log(data.url);`,
    },
    apiEndpoint: 'POST /v1/upload',
    competitors: ['AWS S3 Presigned URLs', 'Cloudinary', 'Imgix', 'Uploadcare'],
    keywords: ['image upload api', 'image hosting api', 'agent image storage', 'upload image get url api', 'hosted image api'],
    relatedTools: ['dlq', 'checkpoint'],
  },
];

export function getToolBySlug(slug: string): ToolSEO | undefined {
  return tools.find((t) => t.slug === slug);
}

export function getAllToolSlugs(): string[] {
  return tools.map((t) => t.slug);
}
