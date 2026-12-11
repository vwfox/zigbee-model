/**
 * Workaround for EMFTs: BasicResource.getEObjectByID walks all contents for
 * every lookup, so loading a model with many ID references is quadratic
 * (zcl.xmi: ~12 s on a laptop, many minutes on a Raspberry Pi 3).
 *
 * Java EMF keeps an ID map per resource. This patch does the same: one walk
 * builds the map, and it is rebuilt only when a lookup misses (the resource
 * grew or changed). Remove it once EMFTs caches IDs itself.
 *
 * Import this module before loading any resource.
 */
import { BasicResource, type EObject } from '@emfts/core';

const cache = new WeakMap<object, Map<string, EObject>>();

function build(resource: any): Map<string, EObject> {
  const map = new Map<string, EObject>();
  const iterator = resource.getAllContents();
  for (let r = iterator.next(); !r.done; r = iterator.next()) {
    const obj = r.value as EObject;
    const idAttribute = obj.eClass().getEIDAttribute();
    if (!idAttribute) continue;
    const id = obj.eGet(idAttribute);
    if (id !== null && id !== undefined && !map.has(String(id))) map.set(String(id), obj);
  }
  cache.set(resource, map);
  return map;
}

(BasicResource.prototype as any).getEObjectByID = function getEObjectByID(id: string): EObject | null {
  const hit = cache.get(this)?.get(id);
  // A hit is only trusted while the object still belongs to this resource and keeps its id.
  if (hit && hit.eResource() === this && String(hit.eGet(hit.eClass().getEIDAttribute()!)) === id) return hit;
  return build(this).get(id) ?? null;
};
