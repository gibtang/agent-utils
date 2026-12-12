/**
 * Client-side tool-schema converter (#34).
 *
 * Converts one tool/function definition between the four schema dialects
 * multi-model agent builders deal with:
 *   - openai    — chat.completions `tools` / Responses API function tool
 *   - anthropic — Messages API `tools` with `input_schema`
 *   - gemini    — `functionDeclarations` (OpenAPI 3.0 subset)
 *   - mcp       — MCP tool list with `inputSchema`
 *
 * Normal form: { name, description, parameters: JSONSchema | null }.
 * Dialect-specific output sanitisation drops keys the target provider does not
 * support and reports them as warnings instead of failing the conversion.
 */

import { jsonrepair } from 'jsonrepair';

export type Dialect = 'openai' | 'anthropic' | 'gemini' | 'mcp';

export const DIALECTS: readonly Dialect[] = ['openai', 'anthropic', 'gemini', 'mcp'];

export const DIALECT_LABELS: Record<Dialect, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  mcp: 'MCP',
};

/** Keys Gemini functionDeclarations do not support (OpenAPI 3.0 subset only). */
const GEMINI_UNSUPPORTED = [
  '$schema', '$id', '$anchor', '$ref', '$defs', '$comment', '$dynamicRef', '$dynamicAnchor',
  'definitions', 'definitions:',
  'additionalProperties', 'patternProperties', 'unevaluatedProperties', 'propertyNames',
  'oneOf', 'anyOf', 'allOf', 'not', 'if', 'then', 'else',
  'dependentRequired', 'dependentSchemas',
  'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minProperties', 'maxProperties', 'uniqueItems',
  'contains', 'prefixItems', 'minContains', 'maxContains',
  'const', 'default', 'examples', 'example', 'title',
  'contentEncoding', 'contentMediaType',
] as const;

export interface NormalTool {
  name: string;
  description: string;
  /** JSON Schema for the tool's arguments, or null when the tool takes none. */
  parameters: Record<string, unknown> | null;
}

export interface ConversionSuccess {
  ok: true;
  inputDialect: Dialect;
  /** One pretty-printed JSON document per dialect; keys follow `Dialect`. */
  outputs: Record<Dialect, string>;
  warnings: string[];
  /** Parsed normal-form tools, useful for round-trip tests and validation UI. */
  tools: NormalTool[];
}

export interface ConversionFailure {
  ok: false;
  error: string;
}

export type ConversionResult = ConversionSuccess | ConversionFailure;

// ---------------------------------------------------------------------------
// Detection / extraction
// ---------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Detect the dialect of a single tool-shaped object. */
function detectToolDialect(tool: Record<string, unknown>): Dialect | null {
  if ('input_schema' in tool) return 'anthropic';
  if ('inputSchema' in tool) return 'mcp';
  if (isObject(tool.function)) return 'openai';
  if (tool.type === 'function' && typeof tool.name === 'string') return 'openai';
  if (typeof tool.name === 'string' && 'parameters' in tool) return 'gemini';
  // Minimal { name, description } (no schema key) — MCP is the shape that omits it.
  if (typeof tool.name === 'string') return 'mcp';
  return null;
}

/** Detect the dialect of an already-parsed input document. */
export function detectDialect(parsed: unknown): Dialect | null {
  if (Array.isArray(parsed)) {
    const first = parsed.find(isObject);
    return first ? detectToolDialect(first) : null;
  }
  if (!isObject(parsed)) return null;
  if (Array.isArray(parsed.tools) && parsed.tools.length > 0) {
    const first = parsed.tools.find(isObject);
    return first ? detectToolDialect(first) : null;
  }
  if (Array.isArray(parsed.functionDeclarations) && parsed.functionDeclarations.length > 0) return 'gemini';
  if (Array.isArray(parsed.functions) && parsed.functions.length > 0) return 'gemini';
  const single = detectToolDialect(parsed);
  if (single) return single;
  // { tools: [...] } checked above; bare { functionDeclarations: [] } handled.
  return null;
}

function toNormal(tool: Record<string, unknown>, dialect: Dialect, warnings: string[]): NormalTool | null {
  let name: unknown;
  let description: unknown;
  let parameters: unknown;
  if (dialect === 'openai') {
    const fn = isObject(tool.function) ? tool.function : tool;
    name = fn.name;
    description = fn.description;
    parameters = fn.parameters;
  } else if (dialect === 'anthropic') {
    name = tool.name;
    description = tool.description;
    parameters = tool.input_schema;
  } else if (dialect === 'mcp') {
    name = tool.name;
    description = tool.description;
    parameters = tool.inputSchema;
  } else {
    name = tool.name;
    description = tool.description;
    parameters = tool.parameters;
  }
  if (typeof name !== 'string' || name.trim() === '') {
    return null;
  }
  if (description === undefined) {
    warnings.push(`Tool "${name}" has no description; emitted an empty description.`);
  }
  if (parameters !== undefined && parameters !== null && !isObject(parameters)) {
    warnings.push(`Tool "${name}" has a non-object schema; dropped it.`);
    parameters = null;
  }
  return {
    name,
    description: typeof description === 'string' ? description : '',
    parameters: isObject(parameters) ? parameters : null,
  };
}

/** Extract the normal-form tools from a parsed input document of any shape. */
export function extractTools(parsed: unknown, dialect: Dialect, warnings: string[]): NormalTool[] | null {
  let rawTools: unknown[];
  if (Array.isArray(parsed)) {
    rawTools = parsed;
  } else if (isObject(parsed) && Array.isArray(parsed.tools)) {
    rawTools = parsed.tools;
  } else if (isObject(parsed) && Array.isArray(parsed.functionDeclarations)) {
    rawTools = parsed.functionDeclarations;
  } else if (isObject(parsed) && Array.isArray(parsed.functions)) {
    warnings.push('Gemini "functions" is the legacy field name; converted as functionDeclarations.');
    rawTools = parsed.functions;
  } else if (isObject(parsed)) {
    rawTools = [parsed];
  } else {
    return null;
  }

  const tools: NormalTool[] = [];
  for (const raw of rawTools) {
    if (!isObject(raw)) {
      warnings.push('Skipped a non-object entry in the tool list.');
      continue;
    }
    const normal = toNormal(raw, dialect, warnings);
    if (normal) tools.push(normal);
    else warnings.push('Skipped an entry without a usable "name".');
  }
  return tools.length > 0 ? tools : null;
}

// ---------------------------------------------------------------------------
// Sanitisation / emission
// ---------------------------------------------------------------------------

/** Recursively collect keys the Gemini dialect cannot represent. */
function collectUnsupported(schema: unknown, unsupported: readonly string[], into: Set<string>): void {
  if (Array.isArray(schema)) {
    for (const item of schema) collectUnsupported(item, unsupported, into);
    return;
  }
  if (!isObject(schema)) return;
  for (const key of unsupported) {
    if (key in schema) into.add(key);
  }
  for (const value of Object.values(schema)) collectUnsupported(value, unsupported, into);
}

/**
 * Sanitise a JSON Schema for the Gemini dialect: drop unsupported keys and
 * report each dropped key name once as a warning.
 */
export function sanitizeForGemini(parameters: Record<string, unknown> | null, warnings: string[]): Record<string, unknown> | null {
  if (!parameters) return null;
  const dropped = new Set<string>();
  collectUnsupported(parameters, GEMINI_UNSUPPORTED, dropped);
  for (const key of dropped) {
    warnings.push(`Gemini does not support "${key}"; it was removed from the emitted schema.`);
  }
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!isObject(node)) return node;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if ((GEMINI_UNSUPPORTED as readonly string[]).includes(key)) continue;
      if (key === 'type' && typeof value === 'string') {
        out[key] = value.toLowerCase();
        continue;
      }
      // JSON Schema type arrays ("type": ["string", "null"]) are not valid
      // OpenAPI/Gemini: emit the single non-null type plus `nullable: true`.
      if (key === 'type' && Array.isArray(value)) {
        const nonNull = value.filter((t) => t !== 'null').map(String);
        const nullable = nonNull.length !== value.length;
        if (nonNull.length === 0) {
          warnings.push('Gemini cannot express a "null"-only type; emitted nullable string.');
          out.type = 'string';
        } else {
          if (nonNull.length > 1) {
            warnings.push(`Gemini does not support multiple types (${nonNull.join(', ')}); kept "${nonNull[0]}".`);
          }
          out.type = nonNull[0].toLowerCase();
        }
        if (nullable) out.nullable = true;
        continue;
      }
      out[key] = strip(value);
    }
    return out;
  };
  return strip(parameters) as Record<string, unknown>;
}

/** The OpenAI dialect accepts plain JSON Schema; emitted unchanged. */
export function sanitizeForOpenAI(parameters: Record<string, unknown> | null): Record<string, unknown> | null {
  return parameters ? structuredClone(parameters) : null;
}

// ---------------------------------------------------------------------------
// Conversion entry point
// ---------------------------------------------------------------------------

const EXPECTED_SHAPES =
  'Expected one of: { "tools": [...] } (OpenAI or Anthropic), { "functionDeclarations": [...] } (Gemini), ' +
  '{ "tools": [{ "name", "inputSchema" }] } (MCP), a bare array of tool objects, or a single tool object.';

function emitOpenAI(tools: NormalTool[]): string {
  return JSON.stringify(
    {
      tools: tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: sanitizeForOpenAI(t.parameters) ?? {} },
      })),
    },
    null,
    2,
  );
}

function emitAnthropic(tools: NormalTool[]): string {
  return JSON.stringify(
    {
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters ?? { type: 'object', properties: {} },
      })),
    },
    null,
    2,
  );
}

function emitGemini(tools: NormalTool[], warnings: string[]): string {
  return JSON.stringify(
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: sanitizeForGemini(t.parameters, warnings) ?? { type: 'object', properties: {} },
      })),
    },
    null,
    2,
  );
}

function emitMcp(tools: NormalTool[]): string {
  return JSON.stringify(
    {
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.parameters ?? { type: 'object', properties: {} },
      })),
    },
    null,
    2,
  );
}

/**
 * Convert a pasted tool definition to every dialect.
 *
 * Tolerates slightly malformed JSON via `jsonrepair` before parsing so
 * definitions copied out of docs still convert.
 */
export function convertToolSchema(inputText: string, forcedDialect?: Dialect): ConversionResult {
  const text = inputText.trim();
  if (!text) return { ok: false, error: 'Paste a tool definition first.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    try {
      parsed = JSON.parse(jsonrepair(text));
    } catch {
      return { ok: false, error: 'Not valid JSON (even after repair). Check braces and quotes.' };
    }
  }

  const dialect = forcedDialect ?? detectDialect(parsed);
  if (!dialect) return { ok: false, error: `Could not detect the schema dialect. ${EXPECTED_SHAPES}` };

  const warnings: string[] = [];
  const tools = extractTools(parsed, dialect, warnings);
  if (!tools) return { ok: false, error: `No tools with a "name" found in the input. ${EXPECTED_SHAPES}` };

  return {
    ok: true,
    inputDialect: dialect,
    tools,
    warnings,
    outputs: {
      openai: emitOpenAI(tools),
      anthropic: emitAnthropic(tools),
      gemini: emitGemini(tools, warnings),
      mcp: emitMcp(tools),
    },
  };
}

/**
 * Round-trip helper used by the test corpus: strip to the semantically
 * meaningful core (name, description, parameters) so dialect wrappers do not
 * participate in equality checks.
 */
export function semanticCore(tools: NormalTool[]): Array<Pick<NormalTool, 'name' | 'description' | 'parameters'>> {
  return tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters ?? null }));
}
