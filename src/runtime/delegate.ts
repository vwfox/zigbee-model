/**
 * The one generic delegate behind every capability.
 *
 * It never knows a capability by name. Everything comes from the models:
 *
 * - outgoing: an EOperation's "zigbee.zcl" annotation references a ZCL
 *   command (or an attribute to write) and maps the operation's parameters
 *   to the command's (`transtime=transition*10`);
 * - incoming: an attribute report or read response is matched to the
 *   EAttributes whose annotation references that ZCL attribute, the value is
 *   transformed (`divide:100`, `bit:0`, `lookup:...`) and set on the device
 *   object; a command received from a device sets an ActionSource attribute
 *   bound to that command;
 * - single-attribute capabilities (numeric, binary, enumLookup) carry their
 *   cluster and attribute names in "zigbee.attribute" and are handled alike.
 */
import type { EAttribute, EClass, EObject, EOperation } from '@emfts/core';
import type { ZclCodec, ZclFrame } from '../codec/zcl-codec.ts';
import type { DeviceRecord } from './model.ts';
import type { Driver } from './driver.ts';

/** A command a device sent that counts as a user action. */
export interface ReceivedAction {
  action: string;
  cluster: string;
  endpoint?: number;
  /** The command's fields by their ZCL names. */
  payload: Record<string, unknown>;
}

export interface Binding {
  /** "cluster.attribute" or "cluster.command()" keys of the referenced ZCL elements. */
  keys: string[];
  details: Map<string, string>;
}

const get = (o: EObject, feature: string): any => o.eGet(o.eClass().getEStructuralFeature(feature)!);

function bindingOf(element: any): Binding | null {
  const zcl = element.getEAnnotation?.('zigbee.zcl');
  if (zcl) {
    const details = new Map<string, string>((zcl.getDetails().keys() as string[]).map((k) => [k, zcl.getDetails().getByKey(k)]));
    return { keys: (zcl.getReferences().toArray() as EObject[]).map((r) => get(r, 'key')), details };
  }
  const attr = element.getEAnnotation?.('zigbee.attribute');
  if (attr) {
    const d = attr.getDetails();
    const cluster = d.getByKey('cluster');
    const attribute = d.getByKey('attribute');
    if (!cluster || attribute === undefined) return null;
    // Attributes given as {"ID":..} are addressed by id: "cluster.#id".
    const key = attribute.startsWith('{') ? `${cluster}.#${JSON.parse(attribute).ID}` : `${cluster}.${attribute}`;
    const details = new Map<string, string>();
    if (d.getByKey('scale')) details.set('transform', `divide:${d.getByKey('scale')}`);
    if (d.getByKey('valueOn')) details.set('valueOn', d.getByKey('valueOn'));
    return { keys: [key], details };
  }
  return null;
}

/** Applies a transform from the binding to a raw ZCL value. */
function decodeValue(raw: any, transform: string | undefined, valueOn?: string): unknown {
  if (valueOn) return raw === JSON.parse(valueOn)[1];
  if (!transform) return typeof raw === 'bigint' ? Number(raw) : raw;
  const [kind, arg] = [transform.split(':')[0], transform.slice(transform.indexOf(':') + 1)];
  const n = Number(raw);
  switch (kind) {
    case 'divide': return n / Number(arg);
    case 'multiply': return n * Number(arg);
    case 'bit': return ((n >> Number(arg)) & 1) === 1;
    case 'lux': return n === 0 ? 0 : Math.round(10 ** ((n - 1) / 10000));
    case 'lookup': {
      const entry = arg.split(',').map((e) => e.split('=')).find(([k]) => Number(k) === n);
      return entry ? entry[1] : String(n);
    }
    default: return n; // multiplier-divisor needs the scaling attributes; raw until those are read
  }
}

/** Inverse transform for values written to the device. */
function encodeValue(value: any, transform: string | undefined): unknown {
  if (!transform) return value;
  const [kind, arg] = [transform.split(':')[0], transform.slice(transform.indexOf(':') + 1)];
  switch (kind) {
    case 'divide': return Math.round(Number(value) * Number(arg));
    case 'multiply': return Math.round(Number(value) / Number(arg));
    case 'lookup': {
      const entry = arg.split(',').map((e) => e.split('=')).find(([, v]) => v === value);
      if (!entry) throw new Error(`value ${value} not in ${arg}`);
      return Number(entry[0]);
    }
    default: return value;
  }
}

/** "level=level; transtime=transition*10" applied to the operation arguments. */
function mapParameters(mapping: string | undefined, args: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const part of (mapping ?? '').split(';').map((p) => p.trim()).filter(Boolean)) {
    const [target, expr] = part.split('=').map((s) => s.trim());
    const [source, factor] = expr.split('*');
    const value = args[source] ?? 0;
    out[target] = factor ? Math.round(Number(value) * Number(factor)) : value;
  }
  return out;
}

export class Delegate {
  private sequence = 0;
  private readonly codec: ZclCodec;
  private readonly driver: Driver;
  /** Called after an attribute of a device object changed. */
  onChange: (device: DeviceRecord, attribute: string, value: unknown) => void = () => {};
  /**
   * Called once for every received command that an ActionSource attribute takes as its
   * action (a binding without "parameter"): an event, also when the action repeats.
   */
  onAction: (device: DeviceRecord, action: ReceivedAction) => void = () => {};

  constructor(codec: ZclCodec, driver: Driver) {
    this.codec = codec;
    this.driver = driver;
  }

  private nextSequence(): number {
    this.sequence = (this.sequence + 1) % 256;
    return this.sequence;
  }

  private endpointFor(device: DeviceRecord, clusterId: number): number {
    return device.endpoints.find((e) => e.inClusters.includes(clusterId))?.id ?? device.endpoints[0]?.id ?? 1;
  }

  /** Invokes an EOperation of the device class, e.g. on(), moveToLevel(level, transition). */
  async invoke(device: DeviceRecord, operationName: string, args: Record<string, any>): Promise<void> {
    const eClass = device.object.eClass() as EClass;
    const operation = (eClass.getEAllOperations().toArray() as EOperation[]).find((o) => o.getName() === operationName);
    if (!operation) throw new Error(`${eClass.getName()} has no operation ${operationName}`);
    const binding = bindingOf(operation);
    if (!binding || !binding.keys.length) throw new Error(`operation ${operationName} is not bound to ZCL`);
    const key = binding.keys[0];
    const clusterName = key.slice(0, key.indexOf('.'));
    const cluster = this.codec.cluster(clusterName);
    const endpoint = this.endpointFor(device, cluster.id);

    let frame: ZclFrame;
    if (key.endsWith('()')) {
      frame = {
        frameType: 'specific', direction: 'clientToServer', disableDefaultResponse: false,
        manufacturerCode: cluster.manufacturerCode, sequence: this.nextSequence(),
        cluster: clusterName, command: key.slice(clusterName.length + 1, -2),
        payload: mapParameters(binding.details.get('parameters'), args),
      };
    } else {
      // Operation bound to an attribute: write it (e.g. Fan.setFanMode).
      const attribute = cluster.attributes.get(key.slice(clusterName.length + 1))!;
      const value = encodeValue(args[binding.details.get('write') ?? 'value'], binding.details.get('transform'));
      frame = {
        frameType: 'global', direction: 'clientToServer', disableDefaultResponse: false,
        manufacturerCode: attribute.manufacturerCode ?? cluster.manufacturerCode, sequence: this.nextSequence(),
        cluster: clusterName, command: 'write', payload: [{ attrId: attribute.id, dataType: attribute.type!.id, attrData: value }],
      };
    }
    await this.driver.send(device.ieee, device.networkAddress, endpoint,
      { bytes: this.codec.encode(frame), clusterId: cluster.id, sequence: frame.sequence, disableDefaultResponse: false });
  }

  /** Reads all bound attributes of a device once (devices that sleep will not answer). */
  async refresh(device: DeviceRecord): Promise<void> {
    const byCluster = new Map<string, Set<string>>();
    for (const attribute of this.boundAttributes(device)) {
      for (const key of attribute.binding.keys) {
        if (key.endsWith('()') || key.includes('#')) continue;
        const [clusterName, attrName] = key.split('.');
        byCluster.set(clusterName, (byCluster.get(clusterName) ?? new Set()).add(attrName));
      }
    }
    for (const [clusterName, attrNames] of byCluster) {
      const cluster = this.codec.cluster(clusterName);
      if (!device.endpoints.some((e) => e.inClusters.includes(cluster.id))) continue;
      const ids = [...attrNames].map((n) => cluster.attributes.get(n)?.id).filter((id): id is number => id !== undefined);
      const frame: ZclFrame = {
        frameType: 'global', direction: 'clientToServer', disableDefaultResponse: true, manufacturerCode: null,
        sequence: this.nextSequence(), cluster: clusterName, command: 'read', payload: ids.map((attrId) => ({ attrId })),
      };
      // The read response also arrives as an ordinary incoming frame and is handled there.
      await this.driver.send(device.ieee, device.networkAddress, this.endpointFor(device, cluster.id),
        { bytes: this.codec.encode(frame), clusterId: cluster.id, sequence: frame.sequence, disableDefaultResponse: true, responseId: 0x01 }, 5000);
    }
  }

  /** EAttributes of the device class that are bound to ZCL, with their binding. */
  boundAttributes(device: DeviceRecord): Array<{ attribute: EAttribute; binding: Binding }> {
    const eClass = device.object.eClass() as EClass;
    const out = [];
    // getEAllAttributes can list an attribute twice when it is inherited along two paths.
    for (const attribute of new Set(eClass.getEAllAttributes().toArray() as EAttribute[])) {
      const binding = bindingOf(attribute);
      if (binding) out.push({ attribute, binding });
    }
    return out;
  }

  /** Decodes an incoming frame and updates the device object. */
  handle(device: DeviceRecord, clusterId: number, bytes: Uint8Array, linkquality?: number, endpoint?: number): ZclFrame | null {
    if (linkquality !== undefined) {
      const lqi = (device.object.eClass() as EClass).getEStructuralFeature('linkquality');
      if (lqi) device.object.eSet(lqi, linkquality);
    }
    let frame: ZclFrame;
    try {
      frame = this.codec.decode(clusterId, bytes);
    } catch (error) {
      console.warn(`${device.friendlyName}: cannot decode frame on cluster 0x${clusterId.toString(16)}: ${(error as Error).message}`);
      return null;
    }
    const cluster = this.codec.cluster(frame.cluster);
    const set = (attribute: EAttribute, value: unknown): void => {
      // ZCL booleans arrive as 0/1; the EAttribute type decides the Java/EMF-level value.
      if (attribute.getEType()?.getName() === 'EBoolean' && typeof value !== 'boolean') value = Boolean(value);
      device.object.eSet(attribute, value);
      this.onChange(device, attribute.getName()!, value);
    };

    if (frame.frameType === 'global' && (frame.command === 'report' || frame.command === 'readRsp')) {
      for (const record of frame.payload) {
        if (record.status !== undefined && record.status !== 0) continue;
        const attr = [...cluster.attributes.values()].find((a) => a.id === record.attrId);
        const keys = [`${cluster.name}.#${record.attrId}`, ...(attr ? [`${cluster.name}.${attr.name}`] : [])];
        // The first reference of a binding is the attribute that carries the value;
        // further references are helpers such as multiplier and divisor.
        for (const { attribute, binding } of this.boundAttributes(device)) {
          if (!keys.includes(binding.keys[0])) continue;
          set(attribute, decodeValue(record.attrData, binding.details.get('transform'), binding.details.get('valueOn')));
        }
      }
    } else if (frame.frameType === 'specific') {
      const commandKey = `${cluster.name}.${frame.direction === 'serverToClient' ? 'response.' : ''}${frame.command}()`;
      let action = false;
      for (const { attribute, binding } of this.boundAttributes(device)) {
        if (!binding.keys.includes(commandKey)) continue;
        const parameter = binding.details.get('parameter');
        if (parameter) set(attribute, decodeValue(frame.payload[parameter], binding.details.get('transform')));
        else { set(attribute, frame.command); action = true; } // ActionSource: the action is the command name
      }
      if (action) {
        const payload = frame.payload && typeof frame.payload === 'object' ? { ...frame.payload } : {};
        this.onAction(device, { action: frame.command, cluster: cluster.name, endpoint, payload });
      }
    }
    return frame;
  }
}
