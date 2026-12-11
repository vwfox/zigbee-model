/**
 * Loads a generated catalog back with EMFTs, validates it with the Ecore
 * validator and prints the resolved attributes and operations of some devices.
 *
 *   npm run verify -- ikea LED2101G4 E2201
 */
import { Diagnostician, EcoreValidator, EResourceSetImpl, EValidatorRegistry, URI, type EClass, type EPackage } from '@emfts/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const [name = 'ikea', ...devices] = process.argv.slice(2);

const resourceSet = new EResourceSetImpl();
const base = resourceSet.createResource(URI.createURI('zigbee.ecore'));
(base as any).loadFromString(readFileSync(join(root, 'model/zigbee.ecore'), 'utf8'));
const catalogResource = resourceSet.createResource(URI.createURI(`catalog-${name}.ecore`));
(catalogResource as any).loadFromString(readFileSync(join(root, `out/catalog-${name}.ecore`), 'utf8'));
const catalog = catalogResource.getContents().get(0) as EPackage;

const ecoreNs = 'http://www.eclipse.org/emf/2002/Ecore';
if (!EValidatorRegistry.INSTANCE.getValidator?.(ecoreNs)) (EValidatorRegistry.INSTANCE as any).put?.(ecoreNs, new EcoreValidator());
let problems = 0;
for (const pkg of [base.getContents().get(0) as EPackage, catalog]) {
  const diagnostic: any = Diagnostician.INSTANCE.validate(pkg);
  const children = diagnostic.getChildren?.() ?? [];
  problems += children.length;
  console.log(`${pkg.getName()}: ${pkg.getEClassifiers().size()} classifiers, severity ${diagnostic.getSeverity()}, ${children.length} problem(s)`);
  for (const child of children.slice(0, 10)) console.log(`  - ${child.getMessage()}`);
}

for (const deviceName of devices) {
  const cls = catalog.getEClassifier(deviceName) as EClass | null;
  if (!cls) {
    console.log(`${deviceName}: not in catalog`);
    continue;
  }
  const attrs = cls.getEAllAttributes().toArray().map((a: any) => `${a.getName()}:${a.getEType()?.getName()}${a.isChangeable() ? '' : ' (ro)'}`);
  const ops = cls.getEAllOperations().toArray().map((o: any) => o.getName());
  console.log(`${deviceName}\n  attributes: ${attrs.join(', ')}\n  operations: ${ops.join(', ') || '-'}`);
}
process.exitCode = problems ? 1 : 0;
