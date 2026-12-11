/**
 * The DDSR tags of the Zigbee devices: the tag paths each implementation asks for when
 * it registers (ServiceImplementation.tags). Kept in one JSON file beside the device data
 * (/data on the Pi), so they survive a restart:
 *
 *   { "0x4c5bb3fffe1a2b3c": ["haus/eg/flur", "taster"] }
 *
 * The key is the IEEE address of the device.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

/**
 * A tag path from user input: ids from the root down, separated by "/". Blanks around an
 * id are dropped; an id may not be empty (the tag service refuses an empty id).
 */
export function tagPath(text: string): string {
  const ids = text.split('/').map((id) => id.trim());
  if (!ids.length || ids.some((id) => !id)) throw new Error(`"${text}" is not a tag path (ids separated by "/", none empty)`);
  if (ids.some((id) => /\s/.test(id))) throw new Error(`"${text}": an id has no blanks`);
  return ids.join('/');
}

/** The tag paths of a list or a comma or line separated text; duplicates dropped. */
export function tagPaths(value: unknown): string[] {
  const items = Array.isArray(value) ? value.map(String) : String(value ?? '').split(/[,\n]/);
  return [...new Set(items.map((t) => t.trim()).filter(Boolean).map(tagPath))];
}

export class TagStore {
  private readonly file: string;
  private entries: Record<string, string[]> = {};

  constructor(file: string) {
    this.file = file;
    if (existsSync(file)) {
      try {
        const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
        for (const [key, value] of Object.entries(data)) {
          try { this.entries[key] = tagPaths(value); } catch (error) { console.warn(`tags of ${key} ignored: ${(error as Error).message}`); }
        }
      } catch (error) {
        console.warn(`${file} could not be read, no tags: ${(error as Error).message}`);
      }
    }
  }

  /** The tags stored under a key ("<node>" or "<node>/<endpoint>"). */
  get(key: string): string[] {
    return [...(this.entries[key] ?? [])];
  }

  /** The tags an endpoint asks for: those of its node and its own. */
  ofEndpoint(nodeId: string, endpoint: number): string[] {
    return [...new Set([...this.get(nodeId), ...this.get(`${nodeId}/${endpoint}`)])];
  }

  all(): Record<string, string[]> {
    return structuredClone(this.entries);
  }

  /** Replaces the tags under a key and writes the file (to a file beside it, then one move). */
  set(key: string, tags: string[]): void {
    if (tags.length) this.entries[key] = tags; else delete this.entries[key];
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.entries, null, 1) + '\n');
    renameSync(tmp, this.file);
  }
}
