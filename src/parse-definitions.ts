/**
 * Reads device definitions from the compiled zigbee-herdsman-converters
 * sources (dist/devices/*.js) without executing them.
 *
 * Executing the library would turn every building block call such as
 * `ikeaLight({colorTemp: true})` into an object of functions, and the
 * arguments would be lost. Parsing the syntax tree keeps the call and its
 * literal arguments, which is exactly what the model needs.
 */
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

/** One building block call from a definition's `extend` array. */
export interface ExtendCall {
  /** Module the function comes from, e.g. "modernExtend" or "ikea". */
  module: string;
  /** Function name, e.g. "ikeaLight". Empty for non-call elements. */
  fn: string;
  /** Literal arguments as JSON; non-literal parts are kept as {"$expr": source}. */
  args: unknown[];
  /** Canonical identity of module, function and arguments. */
  key: string;
  /** Wrapper function this call was inlined from, e.g. "ikea.smartPlugChildLock". */
  via?: string;
}

export interface DeviceDefinition {
  file: string;
  model: string;
  vendor: string;
  description: string;
  zigbeeModels: string[];
  /** Building blocks, or null when the definition uses no `extend`. */
  extend: ExtendCall[] | null;
  /** Names of hand-written converters, for definitions without building blocks. */
  fromZigbee: string[];
  toZigbee: string[];
}

/** Converts a literal expression to JSON; everything else is kept as source text.
 *  Identifiers found in `scope` (local constants of a wrapper function) are replaced by their value. */
export function literal(node: ts.Expression, sf: ts.SourceFile, scope?: Map<string, unknown>): unknown {
  if (ts.isIdentifier(node) && scope?.has(node.text)) return scope.get(node.text);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  if (ts.isParenthesizedExpression(node)) return literal(node.expression, sf, scope);
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((e) => literal(e, sf, scope));
  if (ts.isObjectLiteralExpression(node)) {
    const out: Record<string, unknown> = {};
    for (const p of node.properties) {
      if (ts.isPropertyAssignment(p)) out[propertyName(p.name, sf)] = literal(p.initializer, sf, scope);
      else if (ts.isShorthandPropertyAssignment(p)) out[p.name.text] = scope?.has(p.name.text) ? scope.get(p.name.text) : { $expr: p.name.text };
      else out[`$${p.kind}`] = { $expr: p.getText(sf) };
    }
    return out;
  }
  return { $expr: node.getText(sf) };
}

function propertyName(name: ts.PropertyName, sf: ts.SourceFile): string {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return name.getText(sf);
}

/** Canonical JSON with sorted object keys, so equal arguments give equal keys. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((value as any)[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Maps local import names (m, ikea_1, ...) to module base names, from require() calls. */
export function importNames(sf: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const match = /require\("([^"]+)"\)/.exec(node.initializer.getText(sf));
      if (match) names.set(node.name.text, basename(match[1]));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return names;
}

/** Resolves the callee of `m.fn(...)` or the compiled form `(0, mod_1.fn)(...)`. */
export function callee(expr: ts.Expression): ts.PropertyAccessExpression | ts.Identifier | null {
  let e = expr;
  if (ts.isParenthesizedExpression(e)) e = e.expression;
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.CommaToken) e = e.right;
  if (ts.isPropertyAccessExpression(e) || ts.isIdentifier(e)) return e;
  return null;
}

function extendCall(el: ts.Expression, sf: ts.SourceFile, imports: Map<string, string>): ExtendCall {
  if (ts.isCallExpression(el)) {
    const c = callee(el.expression);
    if (c) {
      const fn = ts.isIdentifier(c) ? c.text : c.name.text;
      const owner = ts.isPropertyAccessExpression(c) ? c.expression.getText(sf) : '';
      // Nested owners such as "ikea_1.ikeaModernExtend" resolve through their first segment.
      const head = owner.split('.')[0];
      const module = imports.get(head) ?? (head.replace(/_\d+$/, '') || basename(sf.fileName, '.js'));
      const args = el.arguments.map((a) => literal(a, sf));
      return { module, fn, args, key: `${module}.${fn}${canonical(args)}` };
    }
  }
  const text = el.getText(sf);
  return { module: '', fn: '', args: [{ $expr: text }], key: `$expr:${text}` };
}

function converterNames(node: ts.Expression | undefined, sf: ts.SourceFile): string[] {
  if (!node) return [];
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((e) => e.getText(sf).replace(/^\w+_\d+\./, ''));
  return [node.getText(sf)];
}

export function parseFile(path: string): DeviceDefinition[] {
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const imports = importNames(sf);
  const found: DeviceDefinition[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const props = new Map<string, ts.Expression>();
      for (const p of node.properties) if (ts.isPropertyAssignment(p)) props.set(propertyName(p.name, sf), p.initializer);
      if (props.has('model') && props.has('vendor') && (props.has('zigbeeModel') || props.has('fingerprint'))) {
        const text = (key: string): string => {
          const v = props.get(key);
          if (!v) return '';
          const lit = literal(v, sf);
          return typeof lit === 'string' ? lit : v.getText(sf);
        };
        const zm = props.get('zigbeeModel');
        const ext = props.get('extend');
        found.push({
          file: basename(path),
          model: text('model'),
          vendor: text('vendor'),
          description: text('description'),
          zigbeeModels: zm ? ([] as unknown[]).concat(literal(zm, sf)).map(String) : [],
          extend: ext && ts.isArrayLiteralExpression(ext) ? ext.elements.map((e) => extendCall(e, sf, imports)) : null,
          fromZigbee: converterNames(props.get('fromZigbee'), sf),
          toZigbee: converterNames(props.get('toZigbee'), sf),
        });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
