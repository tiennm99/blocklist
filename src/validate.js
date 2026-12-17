import { BlockList, isIP } from 'node:net';
import { MAX_EXPRESSION_LENGTH, buildExpression, normaliseIp } from './lists.js';

/** @typedef {import('./lists.js').IpEntry} IpEntry */
/** @typedef {import('./lists.js').PathEntry} PathEntry */

/** Cloudflare's own edge ranges (https://www.cloudflare.com/ips/). */
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
  '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
  '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

/** Private, loopback, link-local, shared, documentation and multicast ranges. */
const NON_PUBLIC_RANGES = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  // No IPv6 rule may cover ::ffff:0:0/96: BlockList checks IPv4 addresses
  // against IPv6 rules through that mapping, so it would match every IPv4.
  '::/128', '::1/128', '64:ff9b::/96', '100::/64', '2001:db8::/32', 'fc00::/7',
  'fe80::/10', 'ff00::/8',
];

/**
 * Builds a BlockList from CIDR strings.
 * @param {string[]} cidrs Ranges such as `10.0.0.0/8`.
 * @returns {BlockList} The list.
 */
function toBlockList(cidrs) {
  const list = new BlockList();
  for (const cidr of cidrs) {
    const [address, prefix] = cidr.split('/');
    const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    list.addSubnet(address, Number(prefix), family);
  }
  return list;
}

const cloudflare = toBlockList(CLOUDFLARE_RANGES);
const nonPublic = toBlockList(NON_PUBLIC_RANGES);

/**
 * Checks one IP entry. Cloudflare lists take IPv4 CIDRs from /8 and IPv6
 * CIDRs from /12 to /64.
 * @param {IpEntry} entry The entry.
 * @returns {string | null} An error message, or null when valid.
 */
function checkIp({ ip }) {
  const [address, prefixText, extra] = ip.split('/');
  const family = isIP(address);
  if (!family || extra !== undefined) return `not an IP address or CIDR: ${ip}`;
  const familyName = family === 6 ? 'ipv6' : 'ipv4';
  if (prefixText !== undefined) {
    if (!/^\d+$/.test(prefixText)) return `bad prefix length: ${ip}`;
    const prefix = Number(prefixText);
    const [min, max] = family === 4 ? [8, 32] : [12, 64];
    if (prefix < min || prefix > max) {
      return `prefix /${prefix} is outside /${min}–/${max} for IPv${family}: ${ip}`;
    }
  }
  if (nonPublic.check(address, familyName)) return `not a public address: ${ip}`;
  if (cloudflare.check(address, familyName)) return `inside Cloudflare's own ranges: ${ip}`;
  return null;
}

/**
 * Validates `ips.txt` entries.
 * @param {IpEntry[]} entries Parsed entries.
 * @returns {string[]} Error messages with line numbers; empty when valid.
 */
export function validateIps(entries) {
  const errors = [];
  const seen = new Map();
  for (const entry of entries) {
    const error = checkIp(entry);
    if (error) errors.push(`ips.txt:${entry.line}: ${error}`);
    if (!/^\d{4}-\d{2}-\d{2} \S/.test(entry.comment)) {
      errors.push(`ips.txt:${entry.line}: comment must be "# YYYY-MM-DD <reason>"`);
    }
    const key = normaliseIp(entry.ip);
    if (seen.has(key)) {
      errors.push(`ips.txt:${entry.line}: duplicate of line ${seen.get(key)}: ${entry.ip}`);
    } else {
      seen.set(key, entry.line);
    }
  }
  return errors;
}

/**
 * Validates `paths.txt` entries and the length of the rule built from them.
 * @param {PathEntry[]} entries Parsed entries.
 * @returns {string[]} Error messages with line numbers; empty when valid.
 */
export function validatePaths(entries) {
  const errors = [];
  const seen = new Map();
  for (const { kind, path, line } of entries) {
    if (!['=', '^', '$', '*'].includes(kind)) {
      errors.push(`paths.txt:${line}: unknown kind "${kind}"; use =, ^, $ or *`);
      continue;
    }
    if (path === '') errors.push(`paths.txt:${line}: empty path`);
    if (path !== path.toLowerCase()) errors.push(`paths.txt:${line}: write the path in lowercase: ${path}`);
    if (/["\\\s]/.test(path)) errors.push(`paths.txt:${line}: quotes, backslashes and spaces are not allowed: ${path}`);
    if ((kind === '=' || kind === '^') && !path.startsWith('/')) {
      errors.push(`paths.txt:${line}: = and ^ paths start with /: ${path}`);
    }
    const key = `${kind} ${path}`;
    if (seen.has(key)) errors.push(`paths.txt:${line}: duplicate of line ${seen.get(key)}: ${key}`);
    else seen.set(key, line);
  }
  if (errors.length === 0) {
    const length = buildExpression(entries).length;
    if (length > MAX_EXPRESSION_LENGTH) {
      errors.push(`paths.txt: the rule expression is ${length} characters; Cloudflare allows ${MAX_EXPRESSION_LENGTH}`);
    }
  }
  return errors;
}

