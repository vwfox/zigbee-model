/**
 * Imports the Zigbee Cluster Library from zigbee-herdsman into an instance of
 * model/zcl.ecore, and adds the custom clusters that device definitions
 * declare with deviceAddCustomCluster(...).
 *
 *   npm run zcl
 *
 * Input:  upstream/zigbee-herdsman/dist/zspec/zcl/definition/*.js
 *         upstream/dist/{lib,devices}/*.js (custom clusters)
 * Output: model/zcl.xmi (versioned: the capability model refers into it)
 *
 * As with the device catalog, the JavaScript is parsed, never executed.
 */
import ts from 'typescript';
import { EResourceSetImpl, URI, type EClass, type EEnum, type EObject, type EPackage } from '@emfts/core';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { callee, canonical, literal } from './parse-definitions.ts';

const root = new URL('..', import.meta.url).pathname;
const definitionDir = join(root, 'upstream/zigbee-herdsman/dist/zspec/zcl/definition');
const herdsmanVersion = JSON.parse(readFileSync(join(root, 'upstream/zigbee-herdsman/package.json'), 'utf8')).version;

// ---------------------------------------------------------------- source parsing

function source(path: string): ts.SourceFile {
  return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
}

/** Reads a compiled TypeScript enum: X[X["NAME"] = 12] = "NAME". */
function compiledEnum(text: string, enumName: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = new RegExp(`${enumName}\\["([A-Za-z0-9_]+)"\\] = (-?(?:0x)?[0-9a-fA-F]+)`, 'g');
  for (const m of text.matchAll(re)) out.set(m[1], Number(m[2]));
  return out;
}

/** The object literal assigned to exports.<name>. */
function exported(sf: ts.SourceFile, name: string): ts.ObjectLiteralExpression {
  let found: ts.ObjectLiteralExpression | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.left.getText(sf) === `exports.${name}` && ts.isObjectLiteralExpression(node.right)) found = node.right;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!found) throw new Error(`exports.${name} not found in ${sf.fileName}`);
  return found;
}

type Json = Record<string, any>;

/** Last segment of an enum reference such as "enums_1.DataType.UINT8" or "...ManufacturerCode.IKEA_OF_SWEDEN". */
function enumRef(value: unknown, enumName: string): string | null {
  const text = value && typeof value === 'object' && '$expr' in (value as Json) ? String((value as Json).$expr) : null;
  const m = text ? new RegExp(`${enumName}\\.([A-Za-z0-9_]+)$`).exec(text) : null;
  return m ? m[1] : null;
}

function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return canonical(value);
}

// ---------------------------------------------------------------- data type table

/** Encoding and byte size by data type name; the ZCL specification fixes both. */
function encodingOf(name: string): [string, number] {
  const bits = Number(/(\d+)$/.exec(name)?.[1] ?? 0);
  if (name === 'NO_DATA' || name === 'UNKNOWN') return ['none', 0];
  if (name === 'BOOLEAN') return ['boolean', 1];
  if (name.startsWith('DATA')) return ['discreteData', bits / 8];
  if (name.startsWith('BITMAP')) return ['bitmap', bits / 8];
  if (name.startsWith('UINT')) return ['unsigned', bits / 8];
  if (name.startsWith('INT')) return ['signed', bits / 8];
  if (name.startsWith('ENUM')) return ['enumeration', bits / 8];
  if (name === 'SEMI_PREC') return ['float', 2];
  if (name === 'SINGLE_PREC') return ['float', 4];
  if (name === 'DOUBLE_PREC') return ['float', 8];
  if (name === 'CHAR_STR') return ['characterString', 1];
  if (name === 'LONG_CHAR_STR') return ['characterString', 2];
  if (name === 'OCTET_STR') return ['octetString', 1];
  if (name === 'LONG_OCTET_STR') return ['octetString', 2];
  if (['ARRAY', 'STRUCT', 'SET', 'BAG'].includes(name)) return ['collection', 0];
  if (['TOD', 'DATE', 'UTC'].includes(name)) return ['time', 4];
  if (name === 'CLUSTER_ID' || name === 'ATTR_ID') return ['identifier', 2];
  if (name === 'BAC_OID') return ['identifier', 4];
  if (name === 'IEEE_ADDR') return ['fixedOctets', 8];
  if (name === 'SEC_KEY') return ['fixedOctets', 16];
  return ['custom', 0];
}

// ---------------------------------------------------------------- model building

const resourceSet = new EResourceSetImpl();
const metaResource = resourceSet.createResource(URI.createURI('zcl.ecore'));
(metaResource as any).loadFromString(readFileSync(join(root, 'model/zcl.ecore'), 'utf8'));
const zcl = metaResource.getContents().get(0) as EPackage;
const factory = zcl.getEFactoryInstance();
const encodingEnum = zcl.getEClassifier('Encoding') as EEnum;

function create(className: string, values: Json): EObject {
  const eClass = zcl.getEClassifier(className) as EClass;
  const obj = factory.create(eClass);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    const feature = eClass.getEStructuralFeature(key);
    if (!feature) throw new Error(`${className} has no feature ${key}`);
    if (feature.isMany()) for (const v of value as unknown[]) (obj.eGet(feature) as any).add(v);
    else obj.eSet(feature, value);
  }
  return obj;
}

const enumsText = readFileSync(join(definitionDir, 'enums.js'), 'utf8');
const dataTypeIds = compiledEnum(enumsText, 'DataType');
const buffaloIds = compiledEnum(enumsText, 'BuffaloZclDataType');
const manufacturerCodes = compiledEnum(readFileSync(join(definitionDir, 'manufacturerCode.js'), 'utf8'), 'ManufacturerCode');

const dataTypes = new Map<string, EObject>();
for (const [name, id] of [...dataTypeIds, ...buffaloIds]) {
  const [encoding, size] = encodingOf(buffaloIds.has(name) ? `B_${name}` : name);
  dataTypes.set(name, create('DataType', {
    name, id: buffaloIds.has(name) ? -1 : id, encoding: encodingEnum.getEEnumLiteral(encoding)?.getInstance?.() ?? encodingEnum.getEEnumLiteral(encoding), size,
  }));
}

const manufacturers = new Map<string, EObject>();
function manufacturer(value: unknown): EObject | null {
  const name = enumRef(value, 'ManufacturerCode');
  const code = name ? manufacturerCodes.get(name) : typeof value === 'number' ? value : undefined;
  if (code === undefined) return null;
  const key = name ?? `CODE_${code}`;
  if (!manufacturers.has(key)) manufacturers.set(key, create('Manufacturer', { name: key, code }));
  return manufacturers.get(key)!;
}

const unresolvedTypes = new Set<string>();
const typeNameById = new Map<number, string>([...dataTypeIds, ...buffaloIds].map(([n, id]) => [id, n]));
function dataType(value: unknown): EObject | null {
  // Most definitions reference the enum; some write the numeric type id directly.
  const name = typeof value === 'number' ? typeNameById.get(value) : enumRef(value, 'BuffaloZclDataType') ?? enumRef(value, 'DataType');
  const type = name ? dataTypes.get(name) : undefined;
  if (!type) unresolvedTypes.add(text(value) ?? 'undefined');
  return type ?? null;
}

function specialValues(special: unknown): EObject[] {
  if (!special || typeof special !== 'object' || Array.isArray(special)) return [];
  return Object.entries(special as Json).map(([value, label]) => create('SpecialValue', { value, label: text(label) }));
}

function attribute(def: Json, clusterName: string): EObject {
  return create('Attribute', {
    key: `${clusterName}.${def.name}`, name: def.name, id: def.ID, type: dataType(def.type),
    required: def.required === true, reportable: def.report === true, writable: def.write === true,
    writeOptional: def.writeOptional === true, scene: def.scene === true, clientSide: def.client === true,
    min: text(def.min), max: text(def.max), default: text(def.default),
    minLength: def.minLen, maxLength: def.maxLen ?? def.length,
    manufacturer: manufacturer(def.manufacturerCode), specialValues: specialValues(def.special),
  });
}

function command(def: Json, keyPrefix: string): EObject {
  const params = Array.isArray(def.parameters) ? def.parameters : [];
  return create('Command', {
    key: `${keyPrefix}.${def.name}()`, name: def.name, id: def.ID, required: def.required === true,
    responseId: typeof def.response === 'number' ? def.response : -1,
    manufacturer: manufacturer(def.manufacturerCode),
    parameters: params.map((p: Json) => create('CommandParameter', {
      name: p.name, type: dataType(p.type), min: text(p.min), max: text(p.max),
      conditions: p.conditions ? canonical(p.conditions).replace(/\{"\$expr":"[\w.]*ParameterCondition\.(\w+)"\}/g, '"$1"') : null,
    })),
  });
}

function cluster(def: Json, definedByDevice: boolean): EObject {
  const list = (o: unknown): Json[] => (o && typeof o === 'object' ? Object.values(o as Json) : []) as Json[];
  return create('Cluster', {
    name: def.name, id: def.ID, manufacturer: manufacturer(def.manufacturerCode), definedByDevice,
    attributes: list(def.attributes).map((a) => attribute(a, def.name)),
    commands: list(def.commands).map((c) => command(c, def.name)),
    commandsResponse: list(def.commandsResponse).map((c) => command(c, `${def.name}.response`)),
  });
}

// Library clusters and foundation commands.
const clusterSource = source(join(definitionDir, 'cluster.js'));
const libraryClusters = literal(exported(clusterSource, 'Clusters'), clusterSource) as Json;
const clusters = new Map<string, EObject>();
for (const def of Object.values(libraryClusters)) clusters.set(def.name, cluster(def, false));

const foundationSource = source(join(definitionDir, 'foundation.js'));
const foundation = literal(exported(foundationSource, 'Foundation'), foundationSource) as Json;
const foundationCommands = Object.values(foundation).map((def: Json) => create('Command', {
  key: `foundation.${def.name}()`, name: def.name, id: def.ID, required: false, responseId: typeof def.response === 'number' ? def.response : -1,
}));

/** Devices also add attributes and commands to existing clusters; merge those that are new by name. */
function extendCluster(target: EObject, addition: EObject): void {
  for (const featureName of ['attributes', 'commands', 'commandsResponse']) {
    const feature = (target.eClass() as EClass).getEStructuralFeature(featureName)!;
    const list = target.eGet(feature) as any;
    const names = new Set(list.toArray().map((o: EObject) => o.eGet((o.eClass() as EClass).getEStructuralFeature('name')!)));
    for (const item of [...(addition.eGet(feature) as any).toArray()] as EObject[]) {
      const itemName = item.eGet((item.eClass() as EClass).getEStructuralFeature('name')!);
      if (!names.has(itemName)) list.add(item);
    }
  }
}

// Custom clusters declared by device definitions: deviceAddCustomCluster("name", {...}).
let customDeclarations = 0;
for (const dir of [join(root, 'upstream/dist/lib'), join(root, 'upstream/dist/devices')]) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const sf = source(join(dir, file));
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const c = callee(node.expression);
        const fn = c ? (ts.isIdentifier(c) ? c.text : c.name.text) : '';
        if (fn === 'deviceAddCustomCluster' && node.arguments.length >= 2 && ts.isObjectLiteralExpression(node.arguments[1])) {
          const def = literal(node.arguments[1], sf) as Json;
          customDeclarations++;
          if (typeof def.name === 'string' && typeof def.ID === 'number') {
            const existing = clusters.get(def.name);
            if (!existing) clusters.set(def.name, cluster(def, true));
            else extendCluster(existing, cluster(def, true));
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

const spec = create('Specification', {
  source: `zigbee-herdsman ${herdsmanVersion}, custom clusters from zigbee-herdsman-converters`,
  dataTypes: [...dataTypes.values()],
  manufacturers: [...manufacturers.values()],
  clusters: [...clusters.values()],
  foundationCommands,
});

const out = resourceSet.createResource(URI.createURI('zcl.xmi'));
out.getContents().add(spec);
writeFileSync(join(root, 'model/zcl.xmi'), (out as any).saveToString());

const all = [...clusters.values()];
const count = (f: string): number => all.reduce((n, c) => n + (c.eGet((c.eClass() as EClass).getEStructuralFeature(f)!) as any).size(), 0);
console.log(`zigbee-herdsman ${herdsmanVersion}
data types:          ${dataTypes.size} (${buffaloIds.size} custom codec types)
manufacturers used:  ${manufacturers.size}
clusters:            ${all.length} (${all.length - Object.keys(libraryClusters).length} declared by devices, from ${customDeclarations} declarations)
attributes:          ${count('attributes')}
commands:            ${count('commands')} + ${count('commandsResponse')} responses, ${foundationCommands.length} foundation
unresolved types:    ${unresolvedTypes.size ? [...unresolvedTypes].slice(0, 10).join(', ') : 'none'}`);
