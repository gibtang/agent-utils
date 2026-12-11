/**
 * #34 — Tool-schema converter test corpus.
 *
 * Covers dialect detection, per-dialect emission shapes, Gemini sanitisation,
 * and the acceptance criterion: round-trip conversion (A→B→A) produces
 * semantically equivalent definitions (name + description + parameters).
 */
import { describe, it, expect } from 'vitest';
import {
  convertToolSchema,
  detectDialect,
  semanticCore,
  type ConversionResult,
  type ConversionSuccess,
  type Dialect,
} from '@/lib/tools/schema-converter';

// --- Corpus -----------------------------------------------------------------

/** Rich tool: nested objects, enum, array, additionalProperties (Gemini-unsafe). */
const WEATHER_OPENAI = {
  tools: [
    {
      type: 'function',
      function: {
        name: 'get_weather',
        description: 'Current weather for a city',
        parameters: {
          type: 'object',
          properties: {
            city: { type: 'string', description: 'City name' },
            unit: { type: 'string', enum: ['c', 'f'] },
            window: {
              type: 'object',
              properties: { from: { type: 'string' }, to: { type: 'string' } },
              required: ['from'],
            },
            alerts: { type: 'array', items: { type: 'string' } },
          },
          required: ['city'],
          additionalProperties: false,
        },
      },
    },
  ],
};

/** Same tool minus Gemini-unsupported keys. */
const WEATHER_GEMINI_SAFE = {
  functionDeclarations: [
    {
      name: 'get_weather',
      description: 'Current weather for a city',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'City name' },
          unit: { type: 'string', enum: ['c', 'f'] },
          alerts: { type: 'array', items: { type: 'string' } },
        },
        required: ['city'],
      },
    },
  ],
};

const SEARCH_ANTHROPIC = {
  tools: [{ name: 'web_search', description: 'Search the web', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }],
};

const FETCH_MCP = {
  tools: [{ name: 'fetch_url', description: 'Fetch a URL', inputSchema: { type: 'object', properties: { url: { type: 'string', format: 'uri' } }, required: ['url'] } }],
};

/** Tool with no parameters at all — minimal { name, description }. */
const PING = { name: 'ping', description: 'No-op check' };

const ok = (r: ConversionResult): ConversionSuccess => {
  expect(r.ok).toBe(true);
  return r as ConversionSuccess;
};

// --- Detection ----------------------------------------------------------------

describe('dialect detection', () => {
  it('detects every wrapper shape', () => {
    expect(detectDialect(WEATHER_OPENAI)).toBe('openai');
    expect(detectDialect(SEARCH_ANTHROPIC)).toBe('anthropic');
    expect(detectDialect(WEATHER_GEMINI_SAFE)).toBe('gemini');
    expect(detectDialect(FETCH_MCP)).toBe('mcp');
    expect(detectDialect(PING)).toBe('mcp');
    // OpenAI Responses API flat function tool.
    expect(detectDialect({ type: 'function', name: 'x', description: 'x', parameters: { type: 'object' } })).toBe('openai');
    // Bare arrays.
    expect(detectDialect([{ name: 'x', input_schema: { type: 'object' } }])).toBe('anthropic');
    expect(detectDialect([{ name: 'x', inputSchema: { type: 'object' } }])).toBe('mcp');
    expect(detectDialect([{ name: 'x', parameters: { type: 'object' } }])).toBe('gemini');
  });

  it('reports undetectable input', () => {
    const r = convertToolSchema('{"not":"a tool"}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Could not detect');
  });
});

// --- Emission shapes -----------------------------------------------------------

describe('emission shapes', () => {
  it('emits valid wrappers for all four dialects', () => {
    const r = ok(convertToolSchema(JSON.stringify(SEARCH_ANTHROPIC)));
    const openai = JSON.parse(r.outputs.openai);
    expect(openai.tools[0]).toMatchObject({ type: 'function', function: { name: 'web_search' } });
    expect(openai.tools[0].function.parameters.required).toEqual(['query']);

    const anthropic = JSON.parse(r.outputs.anthropic);
    expect(anthropic.tools[0].input_schema.properties.query).toBeDefined();

    const gemini = JSON.parse(r.outputs.gemini);
    expect(gemini.functionDeclarations[0].name).toBe('web_search');
    expect(gemini.functionDeclarations[0].parameters.type).toBe('object');

    const mcp = JSON.parse(r.outputs.mcp);
    expect(mcp.tools[0].inputSchema.properties.query).toBeDefined();
  });

  it('defaults a missing schema to an empty object schema', () => {
    const r = ok(convertToolSchema(JSON.stringify(PING)));
    expect(JSON.parse(r.outputs.anthropic).tools[0].input_schema).toEqual({ type: 'object', properties: {} });
    expect(JSON.parse(r.outputs.mcp).tools[0].inputSchema).toEqual({ type: 'object', properties: {} });
    expect(JSON.parse(r.outputs.openai).tools[0].function.parameters).toEqual({});
  });

  it('drops Gemini-unsupported keys and warns instead of failing', () => {
    const r = ok(convertToolSchema(JSON.stringify(WEATHER_OPENAI)));
    const gemini = JSON.parse(r.outputs.gemini).functionDeclarations[0].parameters;
    expect(JSON.stringify(gemini)).not.toContain('additionalProperties');
    expect(r.warnings.some((w) => w.includes('additionalProperties'))).toBe(true);
    // Supported structure survives.
    expect(gemini.properties.window.required).toEqual(['from']);
    expect(gemini.properties.alerts.items.type).toBe('string');
  });

  it('converts JSON Schema type arrays to type + nullable for Gemini', () => {
    const tool = {
      name: 'set_status',
      description: 'Set a status.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: ['string', 'null'], description: 'New status or null to clear.' },
          level: { type: ['integer', 'string', 'null'] },
        },
      },
    };
    const r = ok(convertToolSchema(JSON.stringify({ tools: [tool] })));
    const params = JSON.parse(r.outputs.gemini).functionDeclarations[0].parameters;
    expect(params.properties.status).toEqual({ description: 'New status or null to clear.', type: 'string', nullable: true });
    expect(params.properties.level.type).toBe('integer');
    expect(params.properties.level.nullable).toBe(true);
    expect(r.warnings.some((w) => w.includes('multiple types'))).toBe(true);
  });

  it('strips the full set of Gemini-unsupported JSON Schema keywords', () => {
    const tool = {
      name: 'f',
      description: 'd',
      parameters: {
        type: 'object',
        properties: {
          v: { type: 'number', exclusiveMinimum: 0, multipleOf: 2, default: 4, title: 'v' },
        },
        minProperties: 1,
        maxProperties: 5,
        patternProperties: { '^x$': { type: 'string' } },
      },
    };
    const r = ok(convertToolSchema(JSON.stringify({ tools: [tool] })));
    const gemini = JSON.parse(r.outputs.gemini).functionDeclarations[0].parameters;
    const text = JSON.stringify(gemini);
    for (const key of ['exclusiveMinimum', 'multipleOf', 'default', 'title', 'minProperties', 'maxProperties', 'patternProperties']) {
      expect(text).not.toContain(key);
      expect(r.warnings.some((w) => w.includes(`"${key}"`))).toBe(true);
    }
    expect(gemini.properties.v.type).toBe('number');
  });

  it('repairs slightly malformed JSON input', () => {
    const r = ok(convertToolSchema("{'tools': [{'name': 'x', 'input_schema': {'type': 'object'}}] }"));
    expect(r.inputDialect).toBe('anthropic');
    expect(r.tools[0].name).toBe('x');
  });
});

// --- Round trips ---------------------------------------------------------------

function roundTrip(from: ConversionSuccess, intermediateDialect: Dialect, targetDialect: Dialect) {
  const back = ok(convertToolSchema(from.outputs[intermediateDialect]));
  expect(back.inputDialect).toBe(intermediateDialect);
  const forward = ok(convertToolSchema(back.outputs[targetDialect]));
  return forward;
}

describe('round trips (A→B→A semantically equal)', () => {
  const richOpenAi = ok(convertToolSchema(JSON.stringify(WEATHER_OPENAI)));

  it('openai → anthropic → openai preserves the full schema', () => {
    const result = roundTrip(richOpenAi, 'anthropic', 'openai');
    expect(semanticCore(result.tools)).toEqual(semanticCore(richOpenAi.tools));
    // additionalProperties survives the Anthropic hop (plain JSON Schema there).
    const params = JSON.parse(result.outputs.openai).tools[0].function.parameters;
    expect(params.additionalProperties).toBe(false);
    expect(params.properties.window.required).toEqual(['from']);
  });

  it('openai → mcp → openai preserves the full schema', () => {
    const result = roundTrip(richOpenAi, 'mcp', 'openai');
    expect(semanticCore(result.tools)).toEqual(semanticCore(richOpenAi.tools));
  });

  it('anthropic → openai → anthropic is semantically equal', () => {
    const start = ok(convertToolSchema(JSON.stringify(SEARCH_ANTHROPIC)));
    const result = roundTrip(start, 'openai', 'anthropic');
    expect(semanticCore(result.tools)).toEqual(semanticCore(start.tools));
  });

  it('mcp → anthropic → mcp is semantically equal', () => {
    const start = ok(convertToolSchema(JSON.stringify(FETCH_MCP)));
    const result = roundTrip(start, 'anthropic', 'mcp');
    expect(semanticCore(result.tools)).toEqual(semanticCore(start.tools));
  });

  it('gemini-safe tool survives gemini → openai → gemini', () => {
    const start = ok(convertToolSchema(JSON.stringify(WEATHER_GEMINI_SAFE)));
    const result = roundTrip(start, 'openai', 'gemini');
    expect(semanticCore(result.tools)).toEqual(semanticCore(start.tools));
    expect(JSON.parse(result.outputs.gemini).functionDeclarations[0].parameters.required).toEqual(['city']);
  });

  it('multi-tool arrays convert together', () => {
    const mixed = {
      tools: [
        { type: 'function', function: { name: 'a', description: 'A', parameters: { type: 'object', properties: {} } } },
        { type: 'function', function: { name: 'b', description: 'B' } },
      ],
    };
    const start = ok(convertToolSchema(JSON.stringify(mixed)));
    const result = roundTrip(start, 'anthropic', 'openai');
    expect(result.tools.map((t) => t.name)).toEqual(['a', 'b']);
    expect(JSON.parse(result.outputs.anthropic).tools[1].input_schema).toEqual({ type: 'object', properties: {} });
  });
});

// --- Errors --------------------------------------------------------------------

describe('errors', () => {
  it('rejects invalid JSON with a helpful message', () => {
    const r = convertToolSchema('this is not JSON at all {{{');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Not valid JSON');
  });

  it('rejects empty input', () => {
    expect(convertToolSchema('  ').ok).toBe(false);
  });

  it('skips entries without a name and warns', () => {
    const r = convertToolSchema(
      JSON.stringify({ tools: [{ name: 'good', description: 'ok', input_schema: { type: 'object' } }, { description: 'no name here' }] }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tools).toHaveLength(1);
      expect(r.tools[0].name).toBe('good');
      expect(r.warnings.some((w) => w.includes('without a usable "name"'))).toBe(true);
    }
  });

  it('honors a forced dialect over detection', () => {
    // {name, parameters} alone would detect as gemini; force anthropic.
    const r = ok(convertToolSchema(JSON.stringify({ name: 'x', description: 'x', parameters: { type: 'object' } }), 'anthropic'));
    expect(r.inputDialect).toBe('anthropic');
    expect(JSON.parse(r.outputs.openai).tools[0].function.name).toBe('x');
  });
});
