/**
 * Turns the attribute building blocks (numeric, binary, enumLookup, text)
 * into model elements.
 *
 * These blocks are not capabilities: each one describes a single ZCL
 * attribute in its arguments. The generated capability subclass therefore
 * declares exactly one EAttribute, typed from the block:
 *
 *   numeric    -> EInt, or EDouble when scale, precision or step make it fractional
 *   binary     -> EBoolean (valueOn / valueOff kept in the annotation)
 *   enumLookup -> a generated EEnum, shared by all calls with the same lookup
 *   text       -> EString
 *
 * Everything the runtime needs to read and write the attribute stays in the
 * "zigbee.attribute" annotation of the EAttribute.
 */
import {
  BasicEAnnotation, BasicEAttribute, BasicEEnum, BasicEEnumLiteral, getEcorePackage,
  type EClass, type EClassifier, type EPackage,
} from '@emfts/core';
import { canonical, type ExtendCall } from './parse-definitions.ts';

/** snake_case or free text to lowerCamelCase, valid as an EMF name. */
export function camel(raw: string): string {
  const parts = raw.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const name = parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
  return /^[0-9]/.test(name) ? `_${name}` : name || 'value';
}

export function upperCamel(raw: string): string {
  const c = camel(raw);
  return c.startsWith('_') ? c : c.charAt(0).toUpperCase() + c.slice(1);
}

function ecoreType(name: string): EClassifier {
  return getEcorePackage().getEClassifier(name)!;
}

function isFractional(opts: Record<string, unknown>): boolean {
  const step = opts.valueStep;
  return opts.scale !== undefined || opts.precision !== undefined || (typeof step === 'number' && !Number.isInteger(step));
}

/** True when the converter accepts writes: access is ALL (the default), SET or STATE_SET.
 *  Tuya datapoint blocks say readOnly instead. */
function writable(opts: Record<string, unknown>): boolean {
  if ('readOnly' in opts) return opts.readOnly !== true;
  const access = typeof opts.access === 'string' ? opts.access : 'ALL';
  return access === 'ALL' || access.includes('SET');
}

/** Shares generated EEnums between calls with the same lookup table. */
export class EnumCache {
  private readonly byLookup = new Map<string, EClassifier>();
  private readonly taken: Set<string>;
  private readonly catalog: EPackage;

  constructor(catalog: EPackage, taken: Set<string>) {
    this.catalog = catalog;
    this.taken = taken;
  }

  get size(): number {
    return this.byLookup.size;
  }

  enumFor(attributeName: string, lookup: Record<string, unknown>): EClassifier {
    const key = canonical(lookup);
    const existing = this.byLookup.get(key);
    if (existing) return existing;
    const eEnum = new BasicEEnum();
    let name = `${upperCamel(attributeName)}Kind`;
    for (let i = 2; this.taken.has(name); i++) name = `${upperCamel(attributeName)}Kind${i}`;
    this.taken.add(name);
    eEnum.setName(name);
    const usedNames = new Set<string>();
    let fallbackValue = 0;
    for (const [label, raw] of Object.entries(lookup)) {
      const literal = new BasicEEnumLiteral();
      let literalName = camel(label);
      for (let i = 2; usedNames.has(literalName); i++) literalName = `${camel(label)}${i}`;
      usedNames.add(literalName);
      literal.setName(literalName);
      literal.setLiteral(label);
      // Lookup values are usually the ZCL numbers; keep them as literal values when they are integers.
      literal.setValue(typeof raw === 'number' && Number.isInteger(raw) ? raw : fallbackValue);
      fallbackValue++;
      eEnum.getELiterals().add(literal);
    }
    this.catalog.getEClassifiers().add(eEnum);
    this.byLookup.set(key, eEnum);
    return eEnum;
  }
}

/** The options object of a block call; empty when the first argument is not an object literal. */
export function options(call: ExtendCall): Record<string, unknown> {
  const first = call.args[0];
  return first && typeof first === 'object' && !Array.isArray(first) ? (first as Record<string, unknown>) : {};
}

/** Attribute name as Zigbee2MQTT exposes it: name, plus "_<endpoint>" for endpoint-specific blocks. */
export function attributeName(call: ExtendCall): string {
  const opts = options(call);
  const name = typeof opts.name === 'string' ? opts.name : call.fn;
  const endpoint = opts.endpointName ?? opts.endpoint;
  return typeof endpoint === 'string' ? `${name}_${endpoint}` : name;
}

/** Adds the single EAttribute described by an attribute building block to its capability class. */
export function addAttribute(cls: EClass, call: ExtendCall, enums: EnumCache): void {
  const opts = options(call);
  const rawName = attributeName(call);
  const attribute = new BasicEAttribute();
  attribute.setName(camel(rawName));

  // Tuya datapoint blocks (dpNumeric, ...) have the same shape as the ZCL ones.
  const kind = call.fn.replace(/^dp([A-Z])/, (_, c: string) => c.toLowerCase());
  switch (kind) {
    case 'binary':
      attribute.setEType(ecoreType('EBoolean'));
      break;
    case 'text':
      attribute.setEType(ecoreType('EString'));
      break;
    case 'enumLookup':
      attribute.setEType(opts.lookup && typeof opts.lookup === 'object' && !('$expr' in (opts.lookup as object))
        ? enums.enumFor(rawName, opts.lookup as Record<string, unknown>)
        : ecoreType('EString'));
      break;
    default:
      attribute.setEType(ecoreType(isFractional(opts) ? 'EDouble' : 'EInt'));
  }
  attribute.setChangeable(writable(opts));

  const annotation = new BasicEAnnotation();
  annotation.setSource('zigbee.attribute');
  const details = annotation.getDetails();
  details.putByKey('name', rawName);
  if (call.via) details.putByKey('via', call.via);
  for (const key of ['cluster', 'attribute', 'dp', 'type', 'readOnly', 'endpoint', 'unit', 'valueMin', 'valueMax', 'valueStep', 'scale', 'precision',
    'access', 'valueOn', 'valueOff', 'endpointName', 'endpointNames', 'entityCategory', 'reporting', 'description']) {
    const value = opts[key];
    if (value !== undefined) details.putByKey(key, typeof value === 'string' ? value : canonical(value));
  }
  attribute.getEAnnotations().add(annotation);
  cls.getEStructuralFeatures().add(attribute);
}
