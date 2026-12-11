/**
 * Loads model/zcl.xmi with EMFTs and turns it into plain lookup tables for
 * the codec. The EMF model stays the single source; this is only an index
 * so that encoding a frame does not walk EObjects.
 */
import '../emfts-id-cache.ts';
import { EPackageRegistry, EResourceSetImpl, URI, type EObject, type EPackage } from '@emfts/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface DataType { name: string; id: number; encoding: string; size: number }
export interface Parameter { name: string; type: DataType; conditions: Condition[] }
export interface Command { name: string; id: number; key: string; parameters: Parameter[] }
export interface Attribute { name: string; id: number; key: string; type: DataType | null; manufacturerCode: number | null }
export interface Cluster {
  name: string; id: number; manufacturerCode: number | null;
  attributes: Map<string | number, Attribute>;
  commands: Map<string | number, Command>;
  responses: Map<string | number, Command>;
}
export type Condition = Record<string, any> & { type: string };

export interface ZclIndex {
  dataTypes: Map<string | number, DataType>;
  clusters: Map<string, Cluster>;
  /** Clusters by numeric id; several manufacturer-specific clusters may share one id. */
  clustersById: Map<number, Cluster[]>;
  foundation: Map<string | number, Command>;
}

const get = (o: EObject, feature: string): any => o.eGet(o.eClass().getEStructuralFeature(feature)!);
const list = (o: EObject, feature: string): EObject[] => get(o, feature).toArray();

function byNameAndId<T extends { name: string; id: number }>(items: T[]): Map<string | number, T> {
  const map = new Map<string | number, T>();
  for (const item of items) {
    map.set(item.name, item);
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return map;
}

export function loadZclIndex(modelDir: string): ZclIndex {
  const resourceSet = new EResourceSetImpl();
  const load = (file: string): EObject => {
    const resource = resourceSet.createResource(URI.createURI(file));
    (resource as any).loadFromString(readFileSync(join(modelDir, file), 'utf8'));
    return resource.getContents().get(0);
  };
  const metamodel = load('zcl.ecore') as EPackage;
  EPackageRegistry.INSTANCE.set(metamodel.getNsURI()!, metamodel);
  const spec = load('zcl.xmi');

  const dataTypes = new Map<string | number, DataType>();
  const typeOf = new Map<EObject, DataType>();
  for (const t of list(spec, 'dataTypes')) {
    const encoding = get(t, 'encoding');
    const dt: DataType = { name: get(t, 'name'), id: get(t, 'id'), encoding: typeof encoding === 'string' ? encoding : encoding?.getName?.() ?? String(encoding), size: get(t, 'size') };
    typeOf.set(t, dt);
    dataTypes.set(dt.name, dt);
    if (dt.id >= 0) dataTypes.set(dt.id, dt);
  }
  const manufacturerCode = (o: EObject): number | null => {
    const m = get(o, 'manufacturer');
    return m ? get(m, 'code') : null;
  };
  const command = (c: EObject): Command => ({
    name: get(c, 'name'), id: get(c, 'id'), key: get(c, 'key'),
    parameters: list(c, 'parameters').map((p) => ({
      name: get(p, 'name'),
      type: typeOf.get(get(p, 'type'))!,
      conditions: get(p, 'conditions') ? JSON.parse(get(p, 'conditions')) : [],
    })),
  });

  const clusters = new Map<string, Cluster>();
  const clustersById = new Map<number, Cluster[]>();
  for (const c of list(spec, 'clusters')) {
    const cluster: Cluster = {
      name: get(c, 'name'), id: get(c, 'id'), manufacturerCode: manufacturerCode(c),
      attributes: byNameAndId(list(c, 'attributes').map((a) => ({
        name: get(a, 'name'), id: get(a, 'id'), key: get(a, 'key'),
        type: get(a, 'type') ? typeOf.get(get(a, 'type'))! : null, manufacturerCode: manufacturerCode(a),
      }))),
      commands: byNameAndId(list(c, 'commands').map(command)),
      responses: byNameAndId(list(c, 'commandsResponse').map(command)),
    };
    clusters.set(cluster.name, cluster);
    clustersById.set(cluster.id, [...(clustersById.get(cluster.id) ?? []), cluster]);
  }
  return { dataTypes, clusters, clustersById, foundation: byNameAndId(list(spec, 'foundationCommands').map(command)) };
}
