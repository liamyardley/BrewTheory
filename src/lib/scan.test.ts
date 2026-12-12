import { describe, expect, it } from 'vitest';
import { AiError, PRECISE, askAi, cleanFacts, lookUpBean, mergeIntoDraft, parseJson, readLabel, stillMissing, type BeanDraftLike } from './scan';
import { MODEL } from './barista';

const KEY = 'sk-or-v1-test';

/** A fake OpenRouter that records requests and replies with what we give it. */
const fake = (replies: { status?: number; content?: string; annotations?: unknown[]; cost?: number }[]) => {
  const sent: { url: string; body: Record<string, unknown>; auth?: string }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization });
    const r = replies[Math.min(sent.length - 1, replies.length - 1)];
    const status = r.status ?? 200;
    const body = status === 200
      ? { choices: [{ message: { content: r.content ?? '{}', annotations: r.annotations } }], usage: { cost: r.cost } }
      : { error: { message: 'nope' } };
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, sent };
};

const LABEL = JSON.stringify({
  name: 'Kiambu AA', roaster: 'Square Mile', roastDate: '2026-11-30', originCountry: 'kenya', region: null, altitudeMasl: 1750,
  process: 'Washed', varietal: null, roasterNotes: ['Blackcurrant', ' ', 'Grapefruit'], weightG: 350, roastLevel: 'light',
});

describe('asking OpenRouter', () => {
  it('sends the photo to Gemma with strict JSON, privacy on and no web search', async () => {
    const { f, sent } = fake([{ content: LABEL, cost: 0.0004 }]);
    const r = await readLabel(KEY, 'data:image/jpeg;base64,AAAA', f);
    const b = sent[0].body as { model: string; messages: { content: unknown }[]; response_format: { type: string }; provider: Record<string, unknown>; plugins?: unknown };
    expect(sent[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent[0].auth).toBe(`Bearer ${KEY}`);
    expect(b.model).toBe(MODEL);
    expect(b.response_format.type).toBe('json_schema');
    expect(b.provider).toMatchObject({ data_collection: 'deny', require_parameters: true });
    expect(b.plugins).toBeUndefined();
    expect(JSON.stringify(b.messages[1].content)).toContain('data:image/jpeg;base64,AAAA');
    expect(r.facts).toEqual({
      name: 'Kiambu AA', roaster: 'Square Mile', roastDate: '2026-11-30', originCountry: 'Kenya', altitudeMasl: 1750,
      process: 'Washed', roasterNotes: ['Blackcurrant', 'Grapefruit'], weightG: 350, roastLevel: 'Light',
    });
    expect(r.cost).toBe(0.0004);
  });

  it('retries without strict JSON if no provider offers it, keeping privacy on', async () => {
    const { f, sent } = fake([{ status: 404 }, { content: `Sure! \`\`\`json\n${LABEL}\n\`\`\`` }]);
    const r = await readLabel(KEY, 'data:image/jpeg;base64,AAAA', f);
    expect(sent).toHaveLength(2);
    expect(sent[1].body.response_format).toBeUndefined();
    expect(sent[1].body.provider).toEqual({ data_collection: 'deny' });
    expect(r.facts.name).toBe('Kiambu AA');
  });

  it('explains common failures in plain words', async () => {
    await expect(askAi({ key: KEY, system: 's', user: 'u' }, fake([{ status: 402 }]).f)).rejects.toThrow(/out of credit/);
    await expect(askAi({ key: KEY, system: 's', user: 'u' }, fake([{ status: 401 }]).f)).rejects.toThrow(/didn’t accept/);
    expect(() => parseJson('no json here')).toThrow(AiError);
  });
});

describe('looking it up on the roaster’s site', () => {
  const page = (url: string) => JSON.stringify({
    found: true, sourceUrl: url, name: 'Kiambu AA', roaster: 'Square Mile', originCountry: 'Kenya', region: 'Kiambu',
    altitudeMasl: 1800, process: 'Washed', varietal: 'SL28, SL34', roasterNotes: ['Blackcurrant'], roastLevel: null,
  });

  it('searches the web and keeps details from a page the search returned', async () => {
    const { f, sent } = fake([{ content: page('https://shop.squaremilecoffee.com/products/kiambu'), annotations: [
      { type: 'url_citation', url_citation: { url: 'https://shop.squaremilecoffee.com/products/kiambu', title: 'Kiambu' } },
    ] }]);
    const r = await lookUpBean(KEY, { roaster: 'Square Mile', name: 'Kiambu AA' }, f);
    expect(sent[0].body.plugins).toEqual([{ id: 'web', engine: 'exa', max_results: 5 }]);
    expect(r.found).toBe(true);
    expect(r.site).toBe('shop.squaremilecoffee.com');
    expect(r.facts).toMatchObject({ region: 'Kiambu', varietal: 'SL28, SL34', altitudeMasl: 1800 });
    expect(r.facts.roastDate).toBeUndefined();
  });

  it('ignores a page the search never returned (made up)', async () => {
    const { f } = fake([{ content: page('https://made-up.example/kiambu'), annotations: [
      { type: 'url_citation', url_citation: { url: 'https://another-shop.com/x' } },
    ] }]);
    const r = await lookUpBean(KEY, { roaster: 'Square Mile', name: 'Kiambu AA' }, f);
    expect(r.found).toBe(false);
    expect(r.facts).toEqual({});
  });

  it('accepts "not found"', async () => {
    const { f } = fake([{ content: '{"found": false, "sourceUrl": null}' }]);
    expect((await lookUpBean(KEY, { roaster: 'X', name: 'Y' }, f)).found).toBe(false);
  });
});

describe('skipping the web search', () => {
  const blank = { originCountry: '', region: '', process: '', varietal: '', altitudeMasl: undefined };
  it('searches only for what neither the bag nor you have given', () => {
    const full = { originCountry: 'Kenya', region: 'Nyeri', process: 'Washed', varietal: 'SL28', altitudeMasl: 1800 };
    expect(stillMissing(blank, full)).toEqual([]);
    expect(stillMissing(blank, { ...full, varietal: undefined, altitudeMasl: undefined })).toEqual(['varietal', 'altitudeMasl']);
    // Typed in yourself counts as known.
    expect(stillMissing({ ...blank, varietal: 'SL28', altitudeMasl: 1800 }, { ...full, varietal: undefined, altitudeMasl: undefined })).toEqual([]);
  });
});

describe('filling the form', () => {
  const blank: BeanDraftLike = { name: '', roaster: '', roastDate: '', initialWeightG: 250, originCountry: '', region: '', process: '', varietal: '', roasterNotes: '', productUrl: '' };

  it('fills empty fields, bag first, then the website, and replaces the default 250 g', () => {
    const { patch, from } = mergeIntoDraft(blank, { name: 'Kiambu AA', process: 'Washed', weightG: 350 }, { process: 'Natural', region: 'Kiambu' }, { isNew: true, sourceUrl: 'https://x.com/p' });
    expect(patch).toMatchObject({ name: 'Kiambu AA', process: 'Washed', region: 'Kiambu', initialWeightG: 350, productUrl: 'https://x.com/p' });
    expect(from).toMatchObject({ process: 'bag', region: 'web', productUrl: 'web' });
  });

  it('never overwrites what you typed', () => {
    const typed = { ...blank, name: 'My name', initialWeightG: 1000 };
    const { patch } = mergeIntoDraft(typed, { name: 'Bag name', weightG: 350 }, {}, { isNew: true });
    expect(patch.name).toBeUndefined();
    expect(patch.initialWeightG).toBeUndefined();
  });

  it('rejects nonsense from the model', () => {
    expect(cleanFacts({ roastDate: '30/11/2026', altitudeMasl: 99999, weightG: -5, name: 'N/A', roastLevel: 'Charcoal' as never }, { allowDate: true, allowWeight: true })).toEqual({});
  });
});

describe('when an answer can’t be used', () => {
  /** Full OpenRouter replies, one per request. */
  const raw = (...replies: object[]) => {
    const sent: Record<string, unknown>[] = [];
    const f = (async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(replies[Math.min(sent.length, replies.length) - 1]), { status: 200 });
    }) as unknown as typeof fetch;
    return { f, sent };
  };
  const ask = (f: typeof fetch) => askAi({ key: KEY, system: 's', user: 'u', maxTokens: 3000 }, f);
  const cutOff = { provider: 'NextBit', choices: [{ finish_reason: 'length', message: { content: '' } }], usage: { cost: 0.001, completion_tokens: 3000, completion_tokens_details: { reasoning_tokens: 2950 } } };
  const good = { choices: [{ finish_reason: 'stop', message: { content: '{"a":1}' } }], usage: { cost: 0.002 } };

  it('gives a cut-off or empty answer one more try with more room, and counts both costs', async () => {
    const { f, sent } = raw(cutOff, good);
    const r = await ask(f);
    expect(sent.map((b) => b.max_tokens)).toEqual([3000, 9000]);
    expect(sent.every((b) => JSON.stringify(b.reasoning) === '{"enabled":false}')).toBe(true);
    // The second try goes to another provider, at fuller precision.
    expect(sent[0].provider).toEqual({ data_collection: 'deny' });
    expect(sent[1].provider).toEqual({ data_collection: 'deny', quantizations: PRECISE, ignore: ['nextbit'] });
    expect(r.text).toBe('{"a":1}');
    expect(r.cost).toBeCloseTo(0.003);
    const empty = raw({ choices: [{ finish_reason: 'stop', message: { content: null } }] }, good);
    expect((await ask(empty.f)).text).toBe('{"a":1}');
  });
  it('drops the strict format on the retry, where an answer can loop', async () => {
    const { f, sent } = raw(cutOff, good);
    await askAi({ key: KEY, system: 's', user: 'u', schema: { name: 'x', schema: {} }, precise: true }, f);
    expect(sent.map((b) => !!b.response_format)).toEqual([true, false]);
    expect(sent[0].provider).toEqual({ data_collection: 'deny', require_parameters: true, quantizations: PRECISE });
  });
  it('loosens a step at a time when no provider can take it', async () => {
    const { f, sent } = fake([{ status: 404 }, { status: 404 }, { content: '{"a":1}' }]);
    await askAi({ key: KEY, system: 's', user: 'u', schema: { name: 'x', schema: {} }, precise: true }, f);
    expect(sent.map((x) => x.body.provider)).toEqual([
      { data_collection: 'deny', require_parameters: true, quantizations: PRECISE }, { data_collection: 'deny', require_parameters: true }, { data_collection: 'deny' },
    ]);
  });
  it('asks once only when the first answer is fine', async () => {
    const { f, sent } = raw(good);
    await ask(f);
    expect(sent).toHaveLength(1);
  });
  it('says what went wrong, differently each time', async () => {
    await expect(ask(raw(cutOff).f)).rejects.toMatchObject({ kind: 'cut-off', message: expect.stringMatching(/ran out of room.*3,000 tokens, 2,950 of them thinking, NextBit/) });
    await expect(ask(raw({ choices: [{ finish_reason: 'stop', message: { content: ' ' } }] }).f)).rejects.toMatchObject({ kind: 'empty', message: expect.stringMatching(/empty answer/) });
    await expect(ask(raw({ error: { code: 502, message: 'Provider returned error' } }).f)).rejects.toMatchObject({ kind: 'provider', message: expect.stringMatching(/Provider returned error/) });
    await expect(ask(raw({ choices: [{ finish_reason: 'error', error: { message: 'Disconnected' }, message: { content: '{"a"' } }] }).f)).rejects.toMatchObject({ kind: 'provider' });
    await expect(ask(raw({ choices: [{ finish_reason: 'content_filter', message: { content: '' } }] }).f)).rejects.toMatchObject({ kind: 'blocked' });
    expect(() => parseJson('{"a": oops}', '40 tokens')).toThrow(/not in the format.*40 tokens/);
  });
  it('explains a connection that drops halfway', async () => {
    const f = (async () => new Response('{"choi', { status: 200 })) as unknown as typeof fetch;
    await expect(ask(f)).rejects.toMatchObject({ kind: 'offline' });
  });
});
