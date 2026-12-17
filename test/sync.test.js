import { describe, expect, it } from 'vitest';
import { safetyProblem, sync } from '../src/sync.js';

const settings = { accountId: 'a', listName: 'blocklist', zoneId: 'z', ruleId: 'r1' };
const PATHS = '= /.git/config\n';
const EXPRESSION = '(lower(http.request.uri.path) in {"/.git/config"})';

/**
 * A fake API client that records writes.
 * @param {string[]} ips Current list items.
 * @param {string} expression Current rule expression.
 * @returns {object} The fake and its write log.
 */
function fakeCloudflare(ips, expression) {
  const writes = [];
  let items = ips.map((ip) => ({ ip }));
  let rule = { id: 'r1', action: 'block', description: 'probes', enabled: true, expression };
  return {
    writes,
    findList: async () => ({ id: 'l1', name: 'blocklist', kind: 'ip' }),
    listItems: async () => items,
    firewallRuleset: async () => ({ id: 'rs', version: 1, rules: [rule] }),
    replaceItems: async (_a, _l, next) => { writes.push(['items', next.map((i) => i.ip)]); items = next; },
    updateRuleExpression: async (_z, _rs, _r, next) => {
      writes.push(['rule', next]);
      rule = { ...rule, expression: next };
      return { id: 'rs', version: 2, rules: [rule] };
    },
  };
}

const ipsText = (/** @type {string[]} */ ips) => ips.map((ip) => `${ip} # 2026-01-01 scanner`).join('\n');
const many = Array.from({ length: 10 }, (_, i) => `8.8.8.${i + 1}`);

describe('sync', () => {
  it('does nothing when Cloudflare already matches', async () => {
    const cf = fakeCloudflare(['8.8.8.8'], EXPRESSION);
    const result = await sync({ cf, settings, ipsText: ipsText(['8.8.8.8/32']), pathsText: PATHS });
    expect(result).toMatchObject({ added: [], removed: [], ruleChanged: false, applied: false });
    expect(cf.writes).toEqual([]);
  });

  it('writes nothing on a dry run', async () => {
    const cf = fakeCloudflare([], 'old');
    const result = await sync({ cf, settings, ipsText: ipsText(['8.8.8.8']), pathsText: PATHS, dryRun: true });
    expect(result).toMatchObject({ added: ['8.8.8.8'], ruleChanged: true, applied: false });
    expect(cf.writes).toEqual([]);
  });

  it('backs up, then replaces the items and the rule', async () => {
    const cf = fakeCloudflare(['8.8.4.4'], 'old');
    const backups = [];
    await sync({ cf, settings, ipsText: ipsText(['8.8.8.8']), pathsText: PATHS, backup: (s) => backups.push(s) });
    expect(backups).toHaveLength(1);
    expect(cf.writes).toEqual([['items', ['8.8.8.8']], ['rule', EXPRESSION]]);
  });

  it('refuses to remove most of the list unless forced', async () => {
    const cf = fakeCloudflare(many, EXPRESSION);
    const run = (force) => sync({ cf, settings, ipsText: ipsText(many.slice(0, 2)), pathsText: PATHS, force });
    await expect(run(false)).rejects.toThrow('would remove 8 of 10');
    expect(cf.writes).toEqual([]);
    await run(true);
    expect(cf.writes[0][1]).toHaveLength(2);
  });

  it('fails when the rule is missing', async () => {
    const cf = fakeCloudflare([], EXPRESSION);
    await expect(sync({ cf, settings: { ...settings, ruleId: 'nope' }, ipsText: ipsText(['8.8.8.8']), pathsText: PATHS }))
      .rejects.toThrow('rule nope');
  });
});

describe('safetyProblem', () => {
  it('flags an empty source', () => {
    expect(safetyProblem({ current: 5, wanted: 0, removed: 5, paths: 3 })).toContain('no entries');
    expect(safetyProblem({ current: 5, wanted: 5, removed: 0, paths: 0 })).toContain('no entries');
  });

  it('allows small lists to change freely and big ones by half', () => {
    expect(safetyProblem({ current: 4, wanted: 1, removed: 3, paths: 1 })).toBeNull();
    expect(safetyProblem({ current: 10, wanted: 5, removed: 5, paths: 1 })).toBeNull();
  });
});
