/**
 * Loads model/zcl.xmi back with EMFTs and checks that the device catalog only
 * refers to clusters and attributes the ZCL model knows.
 *
 *   npm run zcl-check -- all
 *
 * Every EAttribute of a ZclAttribute capability names its cluster and
 * attribute in the zigbee.attribute annotation; that is the link from the
 * device model to the codec.
 */
import { EPackageRegistry, EResourceSetImpl, URI, type EObject, type EPackage } from '@emfts/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const name = process.argv[2] ?? 'ikea';

const resourceSet = new EResourceSetImpl();
const load = (uri: string, file: string): EObject => {
  const resource = resourceSet.createResource(URI.createURI(uri));
  (resource as any).loadFromString(readFileSync(join(root, file), 'utf8'));
  return resource.getContents().get(0);
};

const zclPackage = load('zcl.ecore', 'model/zcl.ecore') as EPackage;
EPackageRegistry.INSTANCE.set(zclPackage.getNsURI()!, zclPackage);
const spec = load('zcl.xmi', 'model/zcl.xmi');
load('zigbee.ecore', 'model/zigbee.ecore');
const catalog = load(`catalog-${name}.ecore`, `out/catalog-${name}.ecore`) as EPackage;

const get = (o: EObject, f: string): any => o.eGet(o.eClass().getEStructuralFeature(f)!);
// Definitions name a cluster or give its numeric id; standard ids win over device-declared ones.
const clusters = new Map<string, EObject>();
for (const c of get(spec, 'clusters').toArray() as EObject[]) {
  clusters.set(get(c, 'name'), c);
  const id = String(get(c, 'id'));
  if (!clusters.has(id) || !get(c, 'definedByDevice')) clusters.set(id, c);
}
console.log(`zcl.xmi: ${get(spec, 'clusters').size()} clusters loaded`);

let total = 0;
let resolved = 0;
const missingClusters = new Map<string, number>();
const missingAttributes = new Map<string, number>();
for (const classifier of catalog.getEClassifiers().toArray() as any[]) {
  for (const attribute of classifier.getEStructuralFeatures?.().toArray() ?? []) {
    const details = attribute.getEAnnotation('zigbee.attribute')?.getDetails();
    const clusterName = details?.getByKey('cluster');
    const attributeRef = details?.getByKey('attribute');
    if (!clusterName || attributeRef === undefined) continue; // Tuya datapoints have no cluster
    total++;
    const cluster = clusters.get(clusterName);
    if (!cluster) {
      missingClusters.set(clusterName, (missingClusters.get(clusterName) ?? 0) + 1);
      continue;
    }
    // The reference is either an attribute name or {"ID":..,"type":..} for an attribute outside the library.
    // An {"ID":..,"type":..} reference describes its attribute completely and needs no lookup.
    const found = attributeRef.startsWith('{')
      || get(cluster, 'attributes').toArray().some((a: EObject) => get(a, 'name') === attributeRef);
    if (found) resolved++;
    else missingAttributes.set(`${clusterName}.${attributeRef}`, (missingAttributes.get(`${clusterName}.${attributeRef}`) ?? 0) + 1);
  }
}
const top = (m: Map<string, number>): string => [...m].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ') || 'none';
console.log(`catalog ${name}: ${resolved} of ${total} cluster attribute references resolve (${total ? ((100 * resolved) / total).toFixed(1) : 0} %)`);
console.log(`unknown clusters:   ${top(missingClusters)}`);
console.log(`unknown attributes: ${top(missingAttributes)}`);
