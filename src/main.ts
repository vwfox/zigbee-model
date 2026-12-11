/**
 * Generates a device catalog and a coverage report.
 *
 *   npm run catalog -- ikea          one vendor file (dist/devices/ikea.js)
 *   npm run catalog -- all           every vendor file
 *
 * Input:  upstream/dist/devices/*.js (compiled zigbee-herdsman-converters)
 * Output: out/catalog-<name>.ecore, out/report-<name>.md
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatalog } from './build-catalog.ts';
import { parseFile, type DeviceDefinition } from './parse-definitions.ts';
import { capabilitiesOf } from './capability-map.ts';
import { indexWrappers, resolve } from './resolve-wrappers.ts';

const root = new URL('..', import.meta.url).pathname;
const devicesDir = join(root, 'upstream/dist/devices');
const selection = process.argv[2] ?? 'ikea';

const files = selection === 'all'
  ? readdirSync(devicesDir).filter((f) => f.endsWith('.js') && f !== 'index.js')
  : [`${selection}.js`];

const definitions: DeviceDefinition[] = files.flatMap((f) => parseFile(join(devicesDir, f)));

// Unmapped vendor wrappers that call attribute blocks are replaced by those calls.
const wrappers = indexWrappers([join(root, 'upstream/dist/lib'), devicesDir]);
for (const def of definitions) {
  if (def.extend) def.extend = def.extend.flatMap((c) => (capabilitiesOf(c).includes('UnmappedCapability') ? resolve(c, wrappers) : [c]));
}
const result = buildCatalog(join(root, 'model/zigbee.ecore'), selection, definitions);

const ecore = (result.resource as any).saveToString() as string;
writeFileSync(join(root, `out/catalog-${selection}.ecore`), ecore);

const version = JSON.parse(readFileSync(join(root, 'upstream/package.json'), 'utf8')).version;
const extendBased = result.deviceClasses - result.legacyDevices;
const pct = (n: number): string => (result.deviceClasses ? ((100 * n) / result.deviceClasses).toFixed(1) : '0');
const unmapped = [...result.unmapped.entries()].sort((a, b) => b[1] - a[1]);
const report = `# Catalog report: ${selection}

Source: zigbee-herdsman-converters ${version}, ${files.length} vendor file(s).

| | Count |
|---|---|
| Device classes | ${result.deviceClasses} |
| from building blocks (extend) | ${extendBased} (${pct(extendBased)} %) |
| fully mapped (no unmapped building block) | ${result.fullyMapped} (${pct(result.fullyMapped)} %) |
| legacy converters only | ${result.legacyDevices} (${pct(result.legacyDevices)} %) |
| Capability classes (distinct calls) | ${result.capabilityClasses} |
| of which single ZCL attributes (numeric, binary, enumLookup, text) | ${result.attributeClasses} |
| Generated EEnums | ${result.enums} |
| Attributes renamed to resolve name conflicts | ${result.renamedAttributes} |
| Device classes with attribute name conflicts | ${result.nameConflicts.length} |
| Calls with non-literal arguments | ${result.nonLiteralArgs} |
| Unmapped building block functions | ${unmapped.length} |

## Unmapped building blocks

Number of distinct calls per function. Add them to src/capability-map.ts.

${unmapped.length ? unmapped.map(([fn, n]) => `- \`${fn}\`: ${n}`).join('\n') : 'None.'}

## Attribute name conflicts

Device classes that inherit two attributes with the same name, e.g. once per endpoint.

${result.nameConflicts.length ? result.nameConflicts.slice(0, 50).map((c) => `- ${c}`).join('\n') : 'None.'}
`;
writeFileSync(join(root, `out/report-${selection}.md`), report);
console.log(report);
