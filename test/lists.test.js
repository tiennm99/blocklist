import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MAX_EXPRESSION_LENGTH, buildExpression, normaliseIp, parseIps, parsePaths,
} from '../src/lists.js';
import { validateIps, validatePaths } from '../src/validate.js';

const ip = (/** @type {string} */ text) => validateIps(parseIps(text));
const path = (/** @type {string} */ text) => validatePaths(parsePaths(text));

describe('parseIps', () => {
  it('reads the address and comment and skips blank and comment lines', () => {
    expect(parseIps('# header\n\n1.2.3.4   # 2026-01-01 scanner\n')).toEqual([
      { ip: '1.2.3.4', comment: '2026-01-01 scanner', line: 3 },
    ]);
  });
});

describe('validateIps', () => {
  it('accepts public IPv4, IPv6 and CIDRs in range', () => {
    expect(ip('8.8.4.4 # 2026-01-01 scanner\n2001:4860::/48 # 2026-01-01 scanner\n')).toEqual([]);
  });

  it.each([
    ['10.1.2.3', 'not a public address'],
    ['192.168.1.1', 'not a public address'],
    ['fe80::1', 'not a public address'],
    ['::1', 'not a public address'],
    ['127.0.0.1', 'not a public address'],
    ['104.16.1.1', "inside Cloudflare's own ranges"],
    ['1.2.3.0/4', 'outside /8–/32'],
    ['2001:4860::/96', 'outside /12–/64'],
    ['1.2.3', 'not an IP address'],
  ])('rejects %s', (address, message) => {
    expect(ip(`${address} # 2026-01-01 scanner`).join('\n')).toContain(message);
  });

  it('requires a dated reason', () => {
    expect(ip('8.8.4.4 # scanner')[0]).toContain('YYYY-MM-DD');
  });

  it('finds duplicates, including a /32 written for a single address', () => {
    expect(ip('8.8.4.4 # 2026-01-01 a\n8.8.4.4/32 # 2026-01-01 b')[0]).toContain('duplicate of line 1');
  });
});

describe('normaliseIp', () => {
  it('drops single-host suffixes and lowercases', () => {
    expect(normaliseIp('8.8.4.4/32')).toBe('8.8.4.4');
    expect(normaliseIp('2001:DB8::1/128')).toBe('2001:db8::1');
    expect(normaliseIp('8.8.0.0/16')).toBe('8.8.0.0/16');
  });
});

describe('validatePaths', () => {
  it('rejects unknown kinds, uppercase, quotes and relative exact paths', () => {
    const errors = path('? /x\n= /A\n* /"x\n= x').join('\n');
    expect(errors).toContain('unknown kind');
    expect(errors).toContain('lowercase');
    expect(errors).toContain('quotes');
    expect(errors).toContain('start with /');
  });

  it('rejects duplicates', () => {
    expect(path('= /a\n= /a')[0]).toContain('duplicate');
  });

  it('rejects a rule longer than Cloudflare allows', () => {
    const lines = Array.from({ length: 200 }, (_, i) => `* /very-long-probe-path-number-${i}`).join('\n');
    expect(path(lines).join('\n')).toContain(`allows ${MAX_EXPRESSION_LENGTH}`);
  });
});

describe('buildExpression', () => {
  it('groups exact paths into one set after the other kinds', () => {
    expect(buildExpression(parsePaths('= /a\n* /b\n$ .c\n^ /d/\n= /e'))).toBe(
      '(lower(http.request.uri.path) contains "/b")'
      + ' or (ends_with(lower(http.request.uri.path), ".c"))'
      + ' or (starts_with(lower(http.request.uri.path), "/d/"))'
      + ' or (lower(http.request.uri.path) in {"/a" "/e"})',
    );
  });
});

describe('the published lists', () => {
  it('ips.txt is valid', () => {
    expect(validateIps(parseIps(readFileSync('ips.txt', 'utf8')))).toEqual([]);
  });

  it('paths.txt is valid', () => {
    expect(validatePaths(parsePaths(readFileSync('paths.txt', 'utf8')))).toEqual([]);
  });
});
