// Parsing and rule building. No Node-only imports, so a Worker can use it too.

/**
 * @typedef {object} IpEntry
 * @property {string} ip The address or CIDR, as written.
 * @property {string} comment Text after `#`, or an empty string.
 * @property {number} line One-based line number.
 */

/**
 * @typedef {object} PathEntry
 * @property {'=' | '^' | '$' | '*'} kind How the path is matched.
 * @property {string} path The path text.
 * @property {number} line One-based line number.
 */

/**
 * Splits a data file into its meaningful lines, dropping blanks and
 * whole-line comments.
 * @param {string} text File content.
 * @returns {{ text: string, line: number }[]} Lines with their numbers.
 */
function dataLines(text) {
  return text
    .split(/\r?\n/)
    .map((raw, index) => ({ text: raw.trim(), line: index + 1 }))
    .filter(({ text: t }) => t !== '' && !t.startsWith('#'));
}

/**
 * Parses `ips.txt`.
 * @param {string} text File content.
 * @returns {IpEntry[]} One entry per address line.
 */
export function parseIps(text) {
  return dataLines(text).map(({ text: t, line }) => {
    const hash = t.indexOf('#');
    const ip = (hash === -1 ? t : t.slice(0, hash)).trim();
    const comment = hash === -1 ? '' : t.slice(hash + 1).trim();
    return { ip, comment, line };
  });
}

/**
 * Parses `paths.txt`.
 * @param {string} text File content.
 * @returns {PathEntry[]} One entry per path line.
 */
export function parsePaths(text) {
  return dataLines(text).map(({ text: t, line }) => {
    const kind = /** @type {PathEntry['kind']} */ (t[0]);
    return { kind, path: t.slice(1).trim(), line };
  });
}

/**
 * Normalises an address or CIDR for comparison: lowercase, and a single
 * address written without a `/32` or `/128` suffix.
 * @param {string} ip Address or CIDR.
 * @returns {string} Normalised form.
 */
export function normaliseIp(ip) {
  const lower = ip.toLowerCase();
  if (!lower.includes(':') && lower.endsWith('/32')) return lower.slice(0, -3);
  if (lower.includes(':') && lower.endsWith('/128')) return lower.slice(0, -4);
  return lower;
}

/** Longest expression a Cloudflare custom rule accepts. */
export const MAX_EXPRESSION_LENGTH = 4096;

const PATH = 'lower(http.request.uri.path)';

/**
 * Builds the Cloudflare rule expression that matches every path entry.
 * Exact paths share one set; the other kinds get one clause each, in the
 * order contains, ends with, starts with, then the exact set.
 * @param {PathEntry[]} entries Parsed, valid entries.
 * @returns {string} The expression.
 */
export function buildExpression(entries) {
  const of = (/** @type {string} */ kind) => entries.filter((e) => e.kind === kind).map((e) => e.path);
  const clauses = [
    ...of('*').map((p) => `(${PATH} contains "${p}")`),
    ...of('$').map((p) => `(ends_with(${PATH}, "${p}"))`),
    ...of('^').map((p) => `(starts_with(${PATH}, "${p}"))`),
  ];
  const exact = of('=');
  if (exact.length > 0) clauses.push(`(${PATH} in {${exact.map((p) => `"${p}"`).join(' ')}})`);
  return clauses.join(' or ');
}
