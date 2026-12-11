/**
 * Inlines vendor wrapper functions.
 *
 * Many vendor building blocks are thin wrappers around the generic attribute
 * blocks, e.g.
 *
 *   smartPlugChildLock: () => { const resultName = "child_lock"; return m.binary({ name: resultName, ... }) }
 *
 * The device definition only shows `smartPlugChildLock()`, so the attribute is
 * invisible there. This module indexes the functions in dist/lib/*.js and the
 * device files, and when a wrapper's own body (not nested callbacks) calls
 * attribute blocks, the wrapper call is replaced by those calls. Local
 * constants with literal values are substituted, so `name: resultName` keeps
 * its value.
 */
import ts from 'typescript';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ATTRIBUTE_BLOCKS } from './capability-map.ts';
import { callee, canonical, importNames, literal, type ExtendCall } from './parse-definitions.ts';

type FunctionLike = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | ts.MethodDeclaration;

interface Wrapper {
  /** Attribute block calls found directly in the wrapper body. */
  calls: ExtendCall[];
}

function isFunctionLike(node: ts.Node): node is FunctionLike {
  return ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node);
}

/** Attribute block calls in a function body, skipping nested functions such as fzConvert callbacks. */
function attributeCalls(fn: FunctionLike, sf: ts.SourceFile, imports: Map<string, string>): ExtendCall[] {
  const scope = new Map<string, unknown>();
  const calls: ExtendCall[] = [];
  const visit = (node: ts.Node): void => {
    if (node !== fn && isFunctionLike(node)) return;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const value = literal(node.initializer, sf, scope);
      if (!(value && typeof value === 'object' && '$expr' in (value as object))) scope.set(node.name.text, value);
    }
    if (ts.isCallExpression(node)) {
      const c = callee(node.expression);
      const name = c ? (ts.isIdentifier(c) ? c.text : c.name.text) : '';
      if (c && ATTRIBUTE_BLOCKS.has(name)) {
        const owner = ts.isPropertyAccessExpression(c) ? c.expression.getText(sf).split('.')[0] : '';
        const module = imports.get(owner) ?? (owner.replace(/_\d+$/, '') || basename(sf.fileName, '.js'));
        // exposes presets (e.numeric, e.binary, ...) share the names but only describe the UI.
        const generic = module === 'modernExtend' || (name.startsWith('dp') && module !== 'exposes');
        if (!generic) {
          ts.forEachChild(node, visit);
          return;
        }
        const args = node.arguments.map((a) => literal(a, sf, scope));
        calls.push({ module, fn: name, args, key: `${module}.${name}${canonical(args)}` });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(fn);
  return calls;
}

/** Indexes named functions of all given files as "<module>.<name>". */
export function indexWrappers(dirs: string[]): Map<string, Wrapper> {
  const index = new Map<string, Wrapper>();
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
      const sf = ts.createSourceFile(file, readFileSync(join(dir, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      const imports = importNames(sf);
      const module = basename(file, '.js');
      const add = (name: string, fn: FunctionLike): void => {
        if (ATTRIBUTE_BLOCKS.has(name)) return;
        const calls = attributeCalls(fn, sf, imports);
        if (calls.length && !index.has(`${module}.${name}`)) index.set(`${module}.${name}`, { calls });
      };
      const visit = (node: ts.Node): void => {
        if (ts.isFunctionDeclaration(node) && node.name) add(node.name.text, node);
        else if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) add(node.name.text, node);
        else if ((ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && ts.isIdentifier(node.name)
          && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
          add(node.name.text, node.initializer);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
  }
  return index;
}

/** Replaces a wrapper call by the attribute calls it makes; other calls stay as they are. */
export function resolve(call: ExtendCall, index: Map<string, Wrapper>): ExtendCall[] {
  const wrapper = index.get(`${call.module}.${call.fn}`);
  if (!wrapper) return [call];
  return wrapper.calls.map((inner) => ({ ...inner, via: `${call.module}.${call.fn}` }));
}
