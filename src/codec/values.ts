/**
 * Reads and writes single ZCL values. The data type's encoding and size come
 * from the ZCL model; this file only knows how each encoding looks in bytes
 * (little endian, as the ZCL specification defines it).
 */
import type { DataType } from './zcl-index.ts';

export class Writer {
  private bytes: number[] = [];

  u8(v: number): void { this.bytes.push(v & 0xff); }

  uint(v: number | bigint, size: number): void {
    let n = BigInt(v);
    for (let i = 0; i < size; i++) { this.bytes.push(Number(n & 0xffn)); n >>= 8n; }
  }

  raw(data: ArrayLike<number>): void { for (let i = 0; i < data.length; i++) this.bytes.push(data[i] & 0xff); }

  toBytes(): Uint8Array { return Uint8Array.from(this.bytes); }
}

export class Reader {
  private pos = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get remaining(): number { return this.bytes.length - this.pos; }

  u8(): number {
    if (this.pos >= this.bytes.length) throw new Error('read past end of frame');
    return this.bytes[this.pos++];
  }

  uint(size: number): number | bigint {
    let n = 0n;
    for (let i = 0; i < size; i++) n |= BigInt(this.u8()) << BigInt(8 * i);
    return size <= 6 ? Number(n) : n;
  }

  raw(count: number): number[] {
    if (count > this.remaining) throw new Error('read past end of frame');
    const out = Array.from(this.bytes.subarray(this.pos, this.pos + count));
    this.pos += count;
    return out;
  }

  rest(): number[] { return this.raw(this.remaining); }
}

function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >> 10) & 0x1f;
  const frac = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024);
  if (exp === 0x1f) return frac ? NaN : sign * Infinity;
  return sign * 2 ** (exp - 15) * (1 + frac / 1024);
}

function floatToHalf(v: number): number {
  const f32 = new Float32Array([v]);
  const x = new Uint32Array(f32.buffer)[0];
  const sign = (x >> 16) & 0x8000;
  const exp = ((x >> 23) & 0xff) - 127 + 15;
  const frac = (x >> 13) & 0x3ff;
  if (exp <= 0) return sign;
  if (exp >= 0x1f) return sign | 0x7c00;
  return sign | (exp << 10) | frac;
}

/** Signals that a value needs a codec the model only names (custom encoding). */
export class UnsupportedType extends Error {}

/** Types whose value carries its own data type id, e.g. elements of ARRAY or STRUCT. */
type TypeById = (id: number) => DataType;

export function writeValue(w: Writer, type: DataType, value: any, typeById: TypeById): void {
  switch (type.encoding) {
    case 'none': return;
    case 'boolean': w.u8(value ? 1 : 0); return;
    case 'unsigned': case 'bitmap': case 'enumeration': case 'discreteData': case 'identifier': case 'time':
      w.uint(value, type.size); return;
    case 'signed': {
      const bits = BigInt(8 * type.size);
      const n = BigInt(value);
      w.uint(n < 0n ? (1n << bits) + n : n, type.size);
      return;
    }
    case 'float': {
      if (type.size === 2) { w.uint(floatToHalf(value), 2); return; }
      const buf = new DataView(new ArrayBuffer(type.size));
      if (type.size === 4) buf.setFloat32(0, value, true); else buf.setFloat64(0, value, true);
      w.raw(new Uint8Array(buf.buffer));
      return;
    }
    case 'characterString': {
      const bytes = new TextEncoder().encode(String(value));
      w.uint(bytes.length, type.size);
      w.raw(bytes);
      return;
    }
    case 'octetString': {
      const bytes = Array.from(value as ArrayLike<number>);
      w.uint(bytes.length, type.size);
      w.raw(bytes);
      return;
    }
    case 'fixedOctets': {
      if (typeof value === 'string') {
        // IEEE address: written as 0x-prefixed big-endian hex, sent little endian.
        const hex = value.replace(/^0x/, '').padStart(type.size * 2, '0');
        for (let i = type.size - 1; i >= 0; i--) w.u8(parseInt(hex.slice(2 * i, 2 * i + 2), 16));
      } else w.raw(value);
      return;
    }
    case 'collection': {
      if (type.name === 'STRUCT') {
        const elements = value as Array<{ elmType: number; elmVal: any }>;
        w.uint(elements.length, 2);
        for (const e of elements) { w.u8(e.elmType); writeValue(w, typeById(e.elmType), e.elmVal, typeById); }
      } else {
        const { elementType, elements } = value as { elementType: number; elements: any[] };
        w.u8(elementType);
        w.uint(elements.length, 2);
        for (const e of elements) writeValue(w, typeById(elementType), e, typeById);
      }
      return;
    }
    case 'custom':
      if (type.name === 'BUFFER') { w.raw(value); return; }
      if (/^LIST_UINT(8|16|24|32)$/.test(type.name)) {
        const size = Number(type.name.slice(9)) / 8;
        for (const v of value as number[]) w.uint(v, size);
        return;
      }
      throw new UnsupportedType(`no codec for custom type ${type.name}`);
    default:
      throw new UnsupportedType(`no codec for encoding ${type.encoding}`);
  }
}

export function readValue(r: Reader, type: DataType, typeById: TypeById): any {
  switch (type.encoding) {
    case 'none': return undefined;
    case 'boolean': return r.u8();
    case 'unsigned': case 'bitmap': case 'enumeration': case 'discreteData': case 'identifier': case 'time':
      return r.uint(type.size);
    case 'signed': {
      const raw = BigInt(r.uint(type.size));
      const bits = BigInt(8 * type.size);
      const n = raw >= 1n << (bits - 1n) ? raw - (1n << bits) : raw;
      return type.size <= 6 ? Number(n) : n;
    }
    case 'float': {
      if (type.size === 2) return halfToFloat(Number(r.uint(2)));
      const view = new DataView(Uint8Array.from(r.raw(type.size)).buffer);
      return type.size === 4 ? view.getFloat32(0, true) : view.getFloat64(0, true);
    }
    case 'characterString': {
      const length = Number(r.uint(type.size));
      // 0xff / 0xffff marks an invalid (absent) string.
      if (length === (type.size === 1 ? 0xff : 0xffff)) return '';
      return new TextDecoder().decode(Uint8Array.from(r.raw(length)));
    }
    case 'octetString': {
      const length = Number(r.uint(type.size));
      return length === (type.size === 1 ? 0xff : 0xffff) ? [] : r.raw(length);
    }
    case 'fixedOctets': {
      const bytes = r.raw(type.size);
      if (type.name === 'IEEE_ADDR') return `0x${bytes.reverse().map((b) => b.toString(16).padStart(2, '0')).join('')}`;
      return bytes;
    }
    case 'collection': {
      if (type.name === 'STRUCT') {
        const count = Number(r.uint(2));
        const out = [];
        for (let i = 0; i < count; i++) {
          const elmType = r.u8();
          out.push({ elmType, elmVal: readValue(r, typeById(elmType), typeById) });
        }
        return out;
      }
      const elementType = r.u8();
      const count = Number(r.uint(2));
      const elements = [];
      for (let i = 0; i < count; i++) elements.push(readValue(r, typeById(elementType), typeById));
      return { elementType, elements };
    }
    case 'custom':
      if (type.name === 'BUFFER') return r.rest();
      if (/^LIST_UINT(8|16|24|32)$/.test(type.name)) {
        const size = Number(type.name.slice(9)) / 8;
        const out = [];
        while (r.remaining >= size) out.push(r.uint(size));
        return out;
      }
      throw new UnsupportedType(`no codec for custom type ${type.name}`);
    default:
      throw new UnsupportedType(`no codec for encoding ${type.encoding}`);
  }
}

/** Analog types carry a reportable change in configure reporting; discrete ones do not. */
export function isAnalog(type: DataType): boolean {
  return ['unsigned', 'signed', 'float', 'time'].includes(type.encoding);
}
