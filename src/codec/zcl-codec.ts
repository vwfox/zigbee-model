/**
 * Encodes and decodes ZCL frames from the ZCL model.
 *
 * - Cluster-specific commands: parameters, their data types and the
 *   conditions under which a parameter is present all come from zcl.xmi.
 * - Foundation commands (read, write, report, configure reporting, default
 *   response): their payload layout is fixed by the ZCL specification and
 *   written out below; the attribute data types still come from the model.
 */
import { isAnalog, Reader, readValue, Writer, writeValue } from './values.ts';
import type { Cluster, Command, Condition, DataType, Parameter, ZclIndex } from './zcl-index.ts';

export type Direction = 'clientToServer' | 'serverToClient';

export interface ZclFrame {
  frameType: 'global' | 'specific';
  direction: Direction;
  disableDefaultResponse: boolean;
  manufacturerCode: number | null;
  sequence: number;
  cluster: string;
  command: string;
  payload: any;
}

export class ZclCodec {
  private readonly zcl: ZclIndex;

  constructor(zcl: ZclIndex) {
    this.zcl = zcl;
  }

  private typeById = (id: number): DataType => {
    const type = this.zcl.dataTypes.get(id);
    if (!type) throw new Error(`unknown data type 0x${id.toString(16)}`);
    return type;
  };

  /** Picks the cluster for an id; manufacturer-specific clusters share ids and are told apart by the code. */
  cluster(key: string | number, manufacturerCode: number | null = null): Cluster {
    if (typeof key === 'string') {
      const c = this.zcl.clusters.get(key);
      if (!c) throw new Error(`unknown cluster ${key}`);
      return c;
    }
    const candidates = this.zcl.clustersById.get(key) ?? [];
    const c = candidates.find((x) => x.manufacturerCode === manufacturerCode) ?? candidates.find((x) => x.manufacturerCode === null) ?? candidates[0];
    if (!c) throw new Error(`unknown cluster 0x${key.toString(16)}`);
    return c;
  }

  private command(frame: Pick<ZclFrame, 'frameType' | 'direction'>, cluster: Cluster, key: string | number): Command {
    const table = frame.frameType === 'global' ? this.zcl.foundation : frame.direction === 'clientToServer' ? cluster.commands : cluster.responses;
    const c = table.get(key);
    if (!c) throw new Error(`unknown command ${String(key)} for ${frame.frameType === 'global' ? 'foundation' : cluster.name}`);
    return c;
  }

  // ------------------------------------------------------------------ encode

  encode(frame: ZclFrame): Uint8Array {
    const cluster = this.cluster(frame.cluster, frame.manufacturerCode);
    const command = this.command(frame, cluster, frame.command);
    const w = new Writer();
    w.u8((frame.frameType === 'specific' ? 0x01 : 0x00)
      | (frame.manufacturerCode !== null ? 0x04 : 0)
      | (frame.direction === 'serverToClient' ? 0x08 : 0)
      | (frame.disableDefaultResponse ? 0x10 : 0));
    if (frame.manufacturerCode !== null) w.uint(frame.manufacturerCode, 2);
    w.u8(frame.sequence);
    w.u8(command.id);
    if (frame.frameType === 'global') this.writeFoundation(w, command.name, frame.payload);
    else this.writeParameters(w, command.parameters, frame.payload ?? {}, frame.direction);
    return w.toBytes();
  }

  private writeParameters(w: Writer, parameters: Parameter[], payload: Record<string, any>, direction: Direction): void {
    for (const p of parameters) {
      // Optional trailing parameters are written only when the caller gives them.
      if (p.conditions.length && (payload[p.name] === undefined || !this.conditionsHold(p.conditions, payload, direction, null))) continue;
      writeValue(w, p.type, payload[p.name], this.typeById);
    }
  }

  private writeFoundation(w: Writer, name: string, payload: any): void {
    switch (name) {
      case 'read':
        for (const e of payload) w.uint(e.attrId, 2);
        return;
      case 'readRsp':
        for (const e of payload) {
          w.uint(e.attrId, 2);
          w.u8(e.status);
          if (e.status === 0) { w.u8(e.dataType); writeValue(w, this.typeById(e.dataType), e.attrData, this.typeById); }
        }
        return;
      case 'write': case 'writeUndiv': case 'writeNoRsp': case 'report':
        for (const e of payload) { w.uint(e.attrId, 2); w.u8(e.dataType); writeValue(w, this.typeById(e.dataType), e.attrData, this.typeById); }
        return;
      case 'writeRsp': case 'configReportRsp':
        // A single success status stands for all records.
        if (payload.length === 1 && payload[0].status === 0) { w.u8(0); return; }
        for (const e of payload) {
          w.u8(e.status);
          if (name === 'configReportRsp') w.u8(e.direction);
          w.uint(e.attrId, 2);
        }
        return;
      case 'configReport':
        for (const e of payload) {
          w.u8(e.direction);
          w.uint(e.attrId, 2);
          if (e.direction === 0) {
            const type = this.typeById(e.dataType);
            w.u8(e.dataType);
            w.uint(e.minRepIntval, 2);
            w.uint(e.maxRepIntval, 2);
            if (isAnalog(type)) writeValue(w, type, e.repChange, this.typeById);
          } else w.uint(e.timeout, 2);
        }
        return;
      case 'defaultRsp':
        w.u8(payload.cmdId);
        w.u8(payload.statusCode);
        return;
      default:
        throw new Error(`foundation command ${name} is not supported yet`);
    }
  }

  // ------------------------------------------------------------------ decode

  decode(clusterId: number, bytes: Uint8Array): ZclFrame {
    const r = new Reader(bytes);
    const control = r.u8();
    const frameType = (control & 0x03) === 0x01 ? 'specific' : 'global';
    const manufacturerCode = control & 0x04 ? Number(r.uint(2)) : null;
    const direction: Direction = control & 0x08 ? 'serverToClient' : 'clientToServer';
    const sequence = r.u8();
    const commandId = r.u8();
    const cluster = this.cluster(clusterId, manufacturerCode);
    const command = this.command({ frameType, direction }, cluster, commandId);
    const payload = frameType === 'global' ? this.readFoundation(r, command.name) : this.readParameters(r, command.parameters, direction);
    return { frameType, direction, disableDefaultResponse: (control & 0x10) !== 0, manufacturerCode, sequence, cluster: cluster.name, command: command.name, payload };
  }

  private readParameters(r: Reader, parameters: Parameter[], direction: Direction): Record<string, any> {
    const out: Record<string, any> = {};
    for (const p of parameters) {
      if (p.conditions.length && !this.conditionsHold(p.conditions, out, direction, r)) continue;
      out[p.name] = readValue(r, p.type, this.typeById);
    }
    return out;
  }

  private readFoundation(r: Reader, name: string): any {
    const records: any[] = [];
    switch (name) {
      case 'read':
        while (r.remaining) records.push({ attrId: Number(r.uint(2)) });
        return records;
      case 'readRsp':
        while (r.remaining) {
          const attrId = Number(r.uint(2));
          const status = r.u8();
          if (status !== 0) { records.push({ attrId, status }); continue; }
          const dataType = r.u8();
          records.push({ attrId, status, dataType, attrData: readValue(r, this.typeById(dataType), this.typeById) });
        }
        return records;
      case 'write': case 'writeUndiv': case 'writeNoRsp': case 'report':
        while (r.remaining) {
          const attrId = Number(r.uint(2));
          const dataType = r.u8();
          records.push({ attrId, dataType, attrData: readValue(r, this.typeById(dataType), this.typeById) });
        }
        return records;
      case 'writeRsp': case 'configReportRsp':
        if (r.remaining === 1) return [{ status: r.u8() }];
        while (r.remaining) {
          const status = r.u8();
          const record: any = { status };
          if (name === 'configReportRsp') record.direction = r.u8();
          record.attrId = Number(r.uint(2));
          records.push(record);
        }
        return records;
      case 'configReport':
        while (r.remaining) {
          const direction = r.u8();
          const attrId = Number(r.uint(2));
          if (direction !== 0) { records.push({ direction, attrId, timeout: Number(r.uint(2)) }); continue; }
          const dataType = r.u8();
          const type = this.typeById(dataType);
          const record: any = { direction, attrId, dataType, minRepIntval: Number(r.uint(2)), maxRepIntval: Number(r.uint(2)) };
          if (isAnalog(type)) record.repChange = readValue(r, type, this.typeById);
          records.push(record);
        }
        return records;
      case 'defaultRsp':
        return { cmdId: r.u8(), statusCode: r.u8() };
      default:
        return { raw: r.rest() };
    }
  }

  // ------------------------------------------------------------------ conditions

  /** Evaluates the presence conditions of a parameter, as stored in the ZCL model. */
  private conditionsHold(conditions: Condition[], fields: Record<string, any>, direction: Direction, reader: Reader | null): boolean {
    for (const c of conditions) {
      switch (c.type) {
        case 'MINIMUM_REMAINING_BUFFER_BYTES':
          if (reader && reader.remaining < c.value) return false;
          break;
        case 'BITMASK_SET': {
          const set = (Number(fields[c.param]) & c.mask) === c.mask;
          if (c.reversed ? set : !set) return false;
          break;
        }
        case 'BITFIELD_ENUM':
          if (((Number(fields[c.param]) >> c.offset) & ((1 << c.size) - 1)) !== c.value) return false;
          break;
        case 'FIELD_EQUAL':
          if (fields[c.field] !== c.value) return false;
          break;
        case 'FIELD_GT':
          if (!(fields[c.field] > c.value)) return false;
          break;
        case 'DIRECTION_EQUAL':
          if ((c.value === 0 ? 'clientToServer' : 'serverToClient') !== direction) return false;
          break;
        default:
          throw new Error(`unsupported parameter condition ${c.type}`);
      }
    }
    return true;
  }
}
