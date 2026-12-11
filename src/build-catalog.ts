/**
 * Builds the catalog EPackage with EMFTs.
 *
 * - One capability subclass per distinct building block call (module,
 *   function and arguments). Two hundred devices with the same call share
 *   one class. The call is kept in the "zigbee.extend" annotation, so the
 *   runtime delegate can read its parameters.
 * - One EClass per device definition. Its eSuperTypes are Device plus the
 *   capability subclasses of its building blocks.
 * - Definitions without building blocks extend LegacyDevice and keep their
 *   converter names in the "zigbee.legacy" annotation.
 */
import {
  BasicEAnnotation, BasicEAttribute, BasicEClass, BasicEPackage, EResourceSetImpl, URI,
  type EClass, type EPackage, type Resource,
} from '@emfts/core';
import { readFileSync } from 'node:fs';
import { ATTRIBUTE_BLOCKS, capabilitiesOf } from './capability-map.ts';
import { addAttribute, attributeName, EnumCache, upperCamel } from './attribute-blocks.ts';
import type { DeviceDefinition, ExtendCall } from './parse-definitions.ts';
import { canonical } from './parse-definitions.ts';

export interface CatalogResult {
  resource: Resource;
  capabilityClasses: number;
  deviceClasses: number;
  legacyDevices: number;
  unmapped: Map<string, number>;
  nonLiteralArgs: number;
  attributeClasses: number;
  enums: number;
  /** Device classes that inherit two attributes with the same name. */
  nameConflicts: string[];
  /** extend-based devices whose building blocks are all mapped. */
  fullyMapped: number;
  /** Attributes renamed to resolve name conflicts. */
  renamedAttributes: number;
}

function annotate(target: { getEAnnotations(): any }, source: string, details: Record<string, string>): void {
  const annotation = new BasicEAnnotation();
  annotation.setSource(source);
  for (const [key, value] of Object.entries(details)) annotation.getDetails().putByKey(key, value);
  target.getEAnnotations().add(annotation);
}

/** Turns a model name into a valid, unique EClass name. */
function className(raw: string, taken: Set<string>): string {
  let name = raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'Unnamed';
  if (/^[0-9]/.test(name)) name = `_${name}`;
  let unique = name;
  for (let i = 2; taken.has(unique); i++) unique = `${name}_${i}`;
  taken.add(unique);
  return unique;
}

function upperFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function buildCatalog(basePath: string, name: string, definitions: DeviceDefinition[]): CatalogResult {
  const resourceSet = new EResourceSetImpl();
  const baseResource = resourceSet.createResource(URI.createURI('zigbee.ecore'));
  (baseResource as any).loadFromString(readFileSync(basePath, 'utf8'));
  const base = baseResource.getContents().get(0) as EPackage;
  const baseClass = (n: string): EClass => {
    const c = base.getEClassifier(n);
    if (!c) throw new Error(`zigbee.ecore has no class ${n}`);
    return c as EClass;
  };

  const catalog = new BasicEPackage();
  catalog.setName(name.replace(/[^A-Za-z0-9_]/g, '_'));
  catalog.setNsURI(`urn:zigbee-model:catalog:${name}`);
  catalog.setNsPrefix(`zc_${catalog.getName()}`);
  annotate(catalog, 'http://www.eclipse.org/emf/2002/GenModel', {
    documentation: 'Generated from zigbee-herdsman-converters by src/main.ts. Do not edit; regenerate instead.',
  });

  const taken = new Set<string>();
  const capabilityByKey = new Map<string, EClass>();
  const unmapped = new Map<string, number>();
  let nonLiteralArgs = 0;
  let attributeClasses = 0;
  const enums = new EnumCache(catalog, taken);

  const capabilityClass = (call: ExtendCall): EClass => {
    const existing = capabilityByKey.get(call.key);
    if (existing) return existing;
    const cls = new BasicEClass();
    const isAttribute = ATTRIBUTE_BLOCKS.has(call.fn);
    const opts = (call.args[0] ?? {}) as Record<string, unknown>;
    const label = isAttribute ? upperCamel(attributeName(call)) : call.fn ? upperFirst(call.fn) : 'Expression';
    cls.setName(className(label, taken));
    cls.setAbstract(true);
    cls.setInterface(true);
    for (const cap of capabilitiesOf(call)) cls.getESuperTypes().add(baseClass(cap));
    annotate(cls, 'zigbee.extend', { module: call.module, function: call.fn, arguments: canonical(call.args), ...(call.via ? { via: call.via } : {}) });
    if (isAttribute) {
      addAttribute(cls, call, enums);
      attributeClasses++;
    }
    catalog.getEClassifiers().add(cls);
    capabilityByKey.set(call.key, cls);
    if (capabilitiesOf(call).includes('UnmappedCapability')) {
      const label = call.fn ? `${call.module}.${call.fn}` : call.key;
      unmapped.set(label, (unmapped.get(label) ?? 0) + 1);
    }
    if (call.key.includes('"$expr"')) nonLiteralArgs++;
    return cls;
  };

  let legacyDevices = 0;
  let fullyMapped = 0;
  for (const def of definitions) {
    const cls = new BasicEClass();
    cls.setName(className(def.model, taken));
    const details: Record<string, string> = { model: def.model, vendor: def.vendor, description: def.description, source: def.file };
    def.zigbeeModels.forEach((zm, i) => (details[`zigbeeModel.${i}`] = zm));
    annotate(cls, 'zigbee.device', details);
    if (def.extend) {
      cls.getESuperTypes().add(baseClass('Device'));
      if (def.extend.every((call) => !capabilitiesOf(call).includes('UnmappedCapability'))) fullyMapped++;
      for (const call of def.extend) {
        const cap = capabilityClass(call);
        if (!cls.getESuperTypes().contains(cap)) cls.getESuperTypes().add(cap);
      }
    } else {
      cls.getESuperTypes().add(baseClass('LegacyDevice'));
      annotate(cls, 'zigbee.legacy', { fromZigbee: def.fromZigbee.join(', '), toZigbee: def.toZigbee.join(', ') });
      legacyDevices++;
    }
    catalog.getEClassifiers().add(cls);
  }

  // Two supertypes contributing the same attribute name make the class invalid in EMF.
  // Single-attribute capabilities that collide get a device-specific copy with a numbered name;
  // a semantic capability (e.g. ElectricityMeter.power) always keeps the plain name.
  const zclAttribute = baseClass('ZclAttribute');
  const isAttributeClass = (c: EClass): boolean => c.getESuperTypes().contains(zclAttribute);
  const deviceClasses = catalog.getEClassifiers().toArray()
    .filter((c: any) => c.getEAnnotation?.('zigbee.device')) as EClass[];
  let renamedAttributes = 0;
  for (const device of deviceClasses) {
    const supers = device.getESuperTypes().toArray() as EClass[];
    const contributors = new Map<string, EClass[]>();
    for (const sup of supers) {
      for (const a of [...sup.getEAllAttributes().toArray()] as any[]) {
        const list = contributors.get(a.getName()) ?? [];
        if (!list.includes(sup)) list.push(sup);
        contributors.set(a.getName(), list);
      }
    }
    const replacement = new Map<EClass, EClass>();
    for (const [attrName, list] of contributors) {
      if (list.length < 2) continue;
      const keep = list.find((c) => !isAttributeClass(c)) ?? list[0];
      let n = 2;
      for (const sup of list) {
        if (sup === keep || !isAttributeClass(sup) || replacement.has(sup)) continue;
        const copy = new BasicEClass();
        copy.setName(className(`${sup.getName()}_${device.getName()}`, taken));
        copy.setAbstract(true);
        copy.setInterface(true);
        copy.getESuperTypes().add(zclAttribute);
        const extend = sup.getEAnnotation('zigbee.extend');
        if (extend) annotate(copy, 'zigbee.extend', Object.fromEntries(extend.getDetails().toMap()));
        const original: any = sup.getEStructuralFeatures().get(0);
        const attribute = new BasicEAttribute();
        attribute.setName(`${attrName}${n++}`);
        attribute.setEType(original.getEType());
        attribute.setChangeable(original.isChangeable());
        const details = original.getEAnnotation('zigbee.attribute');
        if (details) annotate(attribute, 'zigbee.attribute', Object.fromEntries(details.getDetails().toMap()));
        copy.getEStructuralFeatures().add(attribute);
        catalog.getEClassifiers().add(copy);
        replacement.set(sup, copy);
        renamedAttributes++;
      }
    }
    if (replacement.size) {
      device.getESuperTypes().clear();
      for (const sup of supers) device.getESuperTypes().add(replacement.get(sup) ?? sup);
    }
  }

  const nameConflicts: string[] = [];
  for (const cls of deviceClasses) {
    const names = cls.getEAllAttributes().toArray().map((a: any) => a.getName());
    const duplicates = [...new Set(names.filter((n: string, i: number) => names.indexOf(n) !== i))];
    if (duplicates.length) nameConflicts.push(`${cls.getName()}: ${duplicates.join(', ')}`);
  }

  const resource = resourceSet.createResource(URI.createURI(`catalog-${name}.ecore`));
  resource.getContents().add(catalog);
  return {
    resource,
    capabilityClasses: capabilityByKey.size,
    deviceClasses: definitions.length,
    legacyDevices,
    unmapped,
    nonLiteralArgs,
    attributeClasses,
    enums: enums.size,
    nameConflicts,
    fullyMapped,
    renamedAttributes,
  };
}
