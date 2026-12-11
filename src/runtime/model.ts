/**
 * Loads the three models (zcl.xmi, zigbee.ecore, a catalog) into one EMFTs
 * resource set and creates one dynamic EObject per paired device.
 *
 * Paired devices come from the Zigbee2MQTT database (database.db), which
 * holds the network address, endpoints and model id of each device, so the
 * existing network is taken over without re-pairing. Devices paired later by
 * this runtime are kept in its own database in the same format.
 */
import '../emfts-id-cache.ts';
import { EPackageRegistry, EResourceSetImpl, URI, type EClass, type EObject, type EPackage } from '@emfts/core';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Endpoint { id: number; inClusters: number[]; outClusters: number[] }

export interface DeviceRecord {
  ieee: string;
  networkAddress: number;
  modelId: string;
  friendlyName: string;
  endpoints: Endpoint[];
  object: EObject;
}

export interface Models {
  zigbee: EPackage;
  catalog: EPackage;
  /** Device classes by the model id a device reports (genBasic.modelId). */
  classByModelId: Map<string, EClass>;
}

export function loadModels(modelDir: string, catalogPath: string): Models {
  const resourceSet = new EResourceSetImpl();
  const load = (uri: string, path: string): EObject => {
    const resource = resourceSet.createResource(URI.createURI(uri));
    (resource as any).loadFromString(readFileSync(path, 'utf8'));
    return resource.getContents().get(0);
  };
  const zcl = load('zcl.ecore', join(modelDir, 'zcl.ecore')) as EPackage;
  EPackageRegistry.INSTANCE.set(zcl.getNsURI()!, zcl);
  load('zcl.xmi', join(modelDir, 'zcl.xmi'));
  const zigbee = load('zigbee.ecore', join(modelDir, 'zigbee.ecore')) as EPackage;
  const catalog = load(catalogPath.split('/').pop()!, catalogPath) as EPackage;

  const classByModelId = new Map<string, EClass>();
  for (const c of catalog.getEClassifiers().toArray() as any[]) {
    const details = c.getEAnnotation?.('zigbee.device')?.getDetails();
    if (!details) continue;
    for (const key of details.keys() as string[]) if (key.startsWith('zigbeeModel.')) classByModelId.set(details.getByKey(key), c);
  }
  return { zigbee, catalog, classByModelId };
}

/** Friendly names from the devices section of the Zigbee2MQTT configuration.yaml. */
function friendlyNames(configPath: string): Map<string, string> {
  const names = new Map<string, string>();
  let text = '';
  try { text = readFileSync(configPath, 'utf8'); } catch { return names; }
  for (const m of text.matchAll(/^\s+'(0x[0-9a-f]{16})':\s*\n\s+friendly_name:\s*'?([^'\n]+)'?/gm)) names.set(m[1], m[2].trim());
  return names;
}

/**
 * A device as it is stored: the fields of a Zigbee2MQTT database.db line that the
 * runtime needs. Devices paired by this runtime are kept in the same format in
 * its own database, so both sources are read alike.
 */
export interface StoredDevice {
  ieeeAddr: string;
  nwkAddr: number;
  type: 'Router' | 'EndDevice' | string;
  modelId?: string;
  manufName?: string;
  endpoints?: Record<string, { epId: number; inClusterList?: number[]; outClusterList?: number[] }>;
}

/** Creates the device object for a stored device; null when the catalog has no class for its model id. */
export function createDevice(models: Models, d: StoredDevice, friendlyName: string = d.ieeeAddr): DeviceRecord | null {
  const eClass = d.modelId ? models.classByModelId.get(d.modelId) : undefined;
  if (!eClass) return null;
  const object = eClass.getEPackage()!.getEFactoryInstance().create(eClass);
  const set = (feature: string, value: unknown): void => {
    if (value !== undefined && value !== null) object.eSet(eClass.getEStructuralFeature(feature)!, value);
  };
  set('ieeeAddress', d.ieeeAddr);
  set('networkAddress', d.nwkAddr);
  set('friendlyName', friendlyName);
  set('modelId', d.modelId);
  set('manufacturerName', d.manufName);
  return {
    ieee: d.ieeeAddr, networkAddress: d.nwkAddr, modelId: d.modelId!, friendlyName, object,
    endpoints: Object.values(d.endpoints ?? {}).map((e) => ({ id: e.epId, inClusters: e.inClusterList ?? [], outClusters: e.outClusterList ?? [] })),
  };
}

function readStored(path: string): StoredDevice[] {
  let text = '';
  try { text = readFileSync(path, 'utf8'); } catch { return []; }
  return text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))
    .filter((d) => d.type === 'Router' || d.type === 'EndDevice'); // skips coordinator and groups
}

/**
 * Devices of the Zigbee2MQTT database plus those this runtime paired itself
 * (ownDatabase); an own entry replaces a Zigbee2MQTT entry with the same IEEE address.
 */
export function loadDevices(models: Models, z2mDataDir: string, ownDatabase?: string): { devices: DeviceRecord[]; unknown: string[] } {
  const names = friendlyNames(join(z2mDataDir, 'configuration.yaml'));
  const stored = new Map<string, StoredDevice>();
  for (const d of readStored(join(z2mDataDir, 'database.db'))) stored.set(d.ieeeAddr, d);
  if (ownDatabase) for (const d of readStored(ownDatabase)) stored.set(d.ieeeAddr, d);
  const devices: DeviceRecord[] = [];
  const unknown: string[] = [];
  for (const d of stored.values()) {
    const device = createDevice(models, d, names.get(d.ieeeAddr));
    if (device) devices.push(device);
    else unknown.push(`${d.ieeeAddr} (${d.modelId})`);
  }
  return { devices, unknown };
}

/** Adds or replaces a device in the runtime's own database (one JSON object per line). */
export function storeDevice(ownDatabase: string, device: StoredDevice): void {
  const others = readStored(ownDatabase).filter((d) => d.ieeeAddr !== device.ieeeAddr);
  writeFileSync(ownDatabase, [...others, device].map((d) => JSON.stringify(d)).join('\n') + '\n');
}
