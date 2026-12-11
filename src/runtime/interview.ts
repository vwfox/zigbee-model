/**
 * Interview and setup of a device that joined the network.
 *
 * 1. ZDO: node descriptor (router or end device), active endpoints and the
 *    simple descriptor of each endpoint (input and output clusters);
 * 2. ZCL: genBasic modelId and manufacturerName, which select the device class
 *    in the catalog;
 * 3. setup, derived from the device class and nothing else:
 *    - every EAttribute bound to a ZCL attribute of an input cluster: bind the
 *      cluster to the coordinator and configure reporting with the values of
 *      the zigbee.reporting annotations (attribute first, then Device);
 *    - every EAttribute bound to commands of an output cluster (ActionSource):
 *      bind that cluster to the coordinator, so the commands reach us.
 *
 * End devices fall asleep soon after joining, so every request is retried a
 * few times and the interview runs at once, before anything else.
 */
import type { EAttribute, EClass, EPackage } from '@emfts/core';
import type { ZclCodec, ZclFrame } from '../codec/zcl-codec.ts';
import type { Delegate } from './delegate.ts';
import type { Driver } from './driver.ts';
import { createDevice, type DeviceRecord, type Models, type StoredDevice } from './model.ts';

const UNICAST_BINDING = 0x03;
const COORDINATOR_ENDPOINT = 1;
const GEN_BASIC = 0x0000;
const READ_RSP = 0x01;
const CONFIG_REPORT_RSP = 0x07;

export interface InterviewResult {
  stored: StoredDevice;
  /** Null when the catalog has no class for the model id. */
  device: DeviceRecord | null;
  /** Setup steps that failed; the device works without them, but may not report. */
  problems: string[];
}

async function retry<T>(what: string, attempts: number, action: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await action();
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw new Error(`${what}: ${(last as Error).message}`);
}

export class Interview {
  private sequence = 100;
  private readonly codec: ZclCodec;
  private readonly driver: Driver;
  private readonly models: Models;
  private readonly delegate: Delegate;

  constructor(codec: ZclCodec, driver: Driver, models: Models, delegate: Delegate) {
    this.codec = codec;
    this.driver = driver;
    this.models = models;
    this.delegate = delegate;
  }

  private nextSequence(): number {
    this.sequence = (this.sequence + 1) % 256;
    return this.sequence;
  }

  private async sendFrame(ieee: string, nwk: number, endpoint: number, frame: ZclFrame, responseId: number): Promise<ZclFrame> {
    const cluster = this.codec.cluster(frame.cluster);
    const bytes = await this.driver.send(ieee, nwk, endpoint,
      { bytes: this.codec.encode(frame), clusterId: cluster.id, sequence: frame.sequence, disableDefaultResponse: true, responseId }, 5000);
    if (!bytes) throw new Error(`no response on ${frame.cluster}`);
    return this.codec.decode(cluster.id, bytes);
  }

  async run(ieee: string, nwk: number): Promise<InterviewResult> {
    const node = await retry('node descriptor', 5, () => this.driver.zdoRequest(ieee, nwk, 'NODE_DESCRIPTOR_REQUEST', nwk));
    const type = node.logicalType === 1 ? 'Router' : 'EndDevice';
    const active = await retry('active endpoints', 5, () => this.driver.zdoRequest(ieee, nwk, 'ACTIVE_ENDPOINTS_REQUEST', nwk));
    const endpoints: StoredDevice['endpoints'] = {};
    for (const id of (active.endpointList as number[]).filter((e) => e !== 0).sort((a, b) => a - b)) {
      const sd = await retry(`simple descriptor ${id}`, 5, () => this.driver.zdoRequest(ieee, nwk, 'SIMPLE_DESCRIPTOR_REQUEST', nwk, id));
      endpoints[String(id)] = { epId: id, inClusterList: sd.inClusterList, outClusterList: sd.outClusterList };
    }
    const basicEndpoint = Object.values(endpoints).find((e) => e.inClusterList?.includes(GEN_BASIC))?.epId ?? Object.values(endpoints)[0]?.epId ?? 1;
    const basic = this.codec.cluster('genBasic');
    const ids = ['manufacturerName', 'modelId'].map((n) => basic.attributes.get(n)!.id);
    const rsp = await retry('genBasic', 5, () => this.sendFrame(ieee, nwk, basicEndpoint, {
      frameType: 'global', direction: 'clientToServer', disableDefaultResponse: true, manufacturerCode: null,
      sequence: this.nextSequence(), cluster: 'genBasic', command: 'read', payload: ids.map((attrId) => ({ attrId })),
    }, READ_RSP));
    const value = (id: number): string | undefined => {
      const r = (rsp.payload as any[]).find((x) => x.attrId === id && (x.status ?? 0) === 0);
      // Some devices pad the string with zero bytes.
      return typeof r?.attrData === 'string' ? r.attrData.replace(/\0+$/, '').trim() : undefined;
    };
    const stored: StoredDevice = { ieeeAddr: ieee, nwkAddr: nwk, type, manufName: value(ids[0]), modelId: value(ids[1]), endpoints };

    const device = createDevice(this.models, stored);
    const problems = device ? await this.setup(device) : [];
    return { stored, device, problems };
  }

  /** Reporting values for one attribute: its own zigbee.reporting annotation over the defaults on Device. */
  private reporting(attribute: EAttribute): { min: number; max: number; change: number } {
    const read = (element: any, key: string): string | undefined => element?.getEAnnotation?.('zigbee.reporting')?.getDetails()?.getByKey(key) ?? undefined;
    const device = (this.models.zigbee as EPackage).getEClassifier('Device');
    const pick = (key: string): number => Number(read(attribute, key) ?? read(device, key));
    return { min: pick('minimumInterval'), max: pick('maximumInterval'), change: pick('reportableChange') };
  }

  private async setup(device: DeviceRecord): Promise<string[]> {
    const problems: string[] = [];
    const coordinator = await this.driver.coordinatorIeee();
    const reports = new Map<string, Map<number, EAttribute>>();   // cluster -> attribute id -> EAttribute
    const outgoing = new Set<string>();                           // clusters whose commands we want to receive
    for (const { attribute, binding } of this.delegate.boundAttributes(device)) {
      const key = binding.keys[0];
      if (!key) continue;
      const clusterName = key.slice(0, key.indexOf('.'));
      if (binding.keys.some((k) => k.endsWith('()'))) {
        for (const k of binding.keys) if (k.endsWith('()')) outgoing.add(k.slice(0, k.indexOf('.')));
        continue;
      }
      let cluster;
      try { cluster = this.codec.cluster(clusterName); } catch { continue; }
      const name = key.slice(clusterName.length + 1);
      const zclAttribute = cluster.attributes.get(name.startsWith('#') ? Number(name.slice(1)) : name);
      if (!zclAttribute?.type) continue;
      const byId = reports.get(clusterName) ?? new Map();
      byId.set(zclAttribute.id, attribute);
      reports.set(clusterName, byId);
    }

    const bind = async (endpoint: number, clusterId: number, label: string): Promise<boolean> => {
      try {
        await retry(`bind ${label}`, 3, () => this.driver.zdoRequest(device.ieee, device.networkAddress, 'BIND_REQUEST',
          device.ieee, endpoint, clusterId, UNICAST_BINDING, coordinator, 0, COORDINATOR_ENDPOINT));
        return true;
      } catch (error) {
        problems.push((error as Error).message);
        return false;
      }
    };

    for (const [clusterName, attributes] of reports) {
      const cluster = this.codec.cluster(clusterName);
      const endpoint = device.endpoints.find((e) => e.inClusters.includes(cluster.id));
      if (!endpoint || !(await bind(endpoint.id, cluster.id, clusterName))) continue;
      const payload = [...attributes].map(([attrId, attribute]) => {
        const { min, max, change } = this.reporting(attribute);
        return { direction: 0, attrId, dataType: cluster.attributes.get(attrId)!.type!.id, minRepIntval: min, maxRepIntval: max, repChange: change };
      });
      try {
        await retry(`reporting ${clusterName}`, 3, () => this.sendFrame(device.ieee, device.networkAddress, endpoint.id, {
          frameType: 'global', direction: 'clientToServer', disableDefaultResponse: true, manufacturerCode: cluster.manufacturerCode,
          sequence: this.nextSequence(), cluster: clusterName, command: 'configReport', payload,
        }, CONFIG_REPORT_RSP));
      } catch (error) {
        problems.push((error as Error).message);
      }
    }
    for (const clusterName of outgoing) {
      let cluster;
      try { cluster = this.codec.cluster(clusterName); } catch { continue; }
      const endpoint = device.endpoints.find((e) => e.outClusters.includes(cluster.id));
      if (endpoint) await bind(endpoint.id, cluster.id, `${clusterName} (commands)`);
    }
    return problems;
  }
}

export function className(device: DeviceRecord | null): string | undefined {
  return (device?.object.eClass() as EClass | undefined)?.getName() ?? undefined;
}
