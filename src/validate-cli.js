import { readFileSync } from 'node:fs';
import { parseIps, parsePaths } from './lists.js';
import { validateIps, validatePaths } from './validate.js';

const ips = parseIps(readFileSync('ips.txt', 'utf8'));
const paths = parsePaths(readFileSync('paths.txt', 'utf8'));
const errors = [...validateIps(ips), ...validatePaths(paths)];

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  console.error(`\n${errors.length} problem(s) found.`);
  process.exit(1);
}
console.log(`OK: ${ips.length} IPs, ${paths.length} paths.`);
