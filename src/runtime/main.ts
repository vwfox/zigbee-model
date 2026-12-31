/**
 * Zigbee runtime: takes over the existing network from Zigbee2MQTT and
 * serves the device objects over a small HTTP API.
 *
 *   GET  /                                pairing page (pairing.html): open the network, watch devices join
 *   GET  /devices                         all devices with their current state
 *   GET  /devices/<name>                  one device
 *   POST /devices/<name>/<operation>      invoke an EOperation, JSON body = arguments
 *   POST /devices/<name>/refresh          read the bound attributes once
 *   GET  /network                         the network: channel, PAN, open for joining, last join
 *   POST /network/<operation>             invoke an EOperation of zigbee.ecore Network, e.g. permitJoin {"seconds": 120}
 *   POST /permit-join                     {"seconds": 120} (same as /network/permitJoin)
 *   GET  /tags                            the DDSR tags of all devices, by IEEE address
 *   GET  /devices/<name>/tags             the tags of a device: asked for, and what the tag service of the
 *                                         broker made of them (carried with origin, requested)
 *   PUT  /devices/<name>/tags             {"tags": ["haus/eg/flur"]}: set the tags of a device; registers again
 *
 * A device that joins is interviewed, matched to the catalog, bound and set up
 * for reporting (interview.ts), stored in OWN_DB and offered like the others.
 *
 * <name> is the friendly name or the IEEE address.
 *
 * Environment:
 *   ZIGBEE_PORT     serial port            (default /dev/ttyUSB0)
 *   Z2M_DATA        Zigbee2MQTT data dir   (database.db, configuration.yaml)
 *   BACKUP          coordinator backup, also written by the driver
 *   OWN_DB          devices paired by this runtime (default /data/devices.db)
 *   MODEL_DIR       model directory        (default ../../model)
 *   CATALOG         catalog .ecore         (default ../../out/catalog-ikea.ecore)
 *   HERDSMAN        zigbee-herdsman package dir
 *   HTTP_PORT       default 8090
 *   DDSR_BROKER     broker REST root; when set, devices are registered there
 *   DDSR_ADVERTISE  base URL consumers use to reach this API (default http://<first non-local IPv4>:HTTP_PORT)
 *   DDSR_TAGS_FILE  the DDSR tags of the devices (default /data/ddsr-tags.json)
 *   DDSR_MQTT       MQTT broker for BROADCAST operations (Gecko Messaging), e.g. mqtt://192.168.60.106:1883;
 *                   ActionSource.actions then sends an ActionEvent per user action on
 *                   ddsr/rpc/zigbee/<ieee>/actions. Unset: no messaging, actions only as lastAction.
 *   DDSR_TOKEN_URI …  in the portal: the token of the application's own client, see portal.ts
 */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import type { EAttribute, EClass, EObject, EOperation } from '@emfts/core';
import { loadZclIndex } from '../codec/zcl-index.ts';
import { ZclCodec } from '../codec/zcl-codec.ts';
import { Driver, readBackup } from './driver.ts';
import { Interview } from './interview.ts';
import { Delegate } from './delegate.ts';
import { DdsrRegistration } from './ddsr.ts';
import { Bearer, fetchWithBearer, portalFromEnv } from './portal.ts';
import { Broadcasts } from './messaging.ts';
import { networkInterfaces } from 'node:os';
import { loadDevices, loadModels, storeDevice, type DeviceRecord } from './model.ts';
import { TagStore, tagPaths } from './tags.ts';

const root = new URL('../..', import.meta.url).pathname;
// an empty value (a setting left empty in the portal) counts as unset
const env = (key: string, fallback: string): string => process.env[key] || fallback;
const modelDir = env('MODEL_DIR', join(root, 'model'));
const z2mData = env('Z2M_DATA', '/z2m');

const models = loadModels(modelDir, env('CATALOG', join(root, 'out/catalog-ikea.ecore')));
const ownDb = env('OWN_DB', '/data/devices.db');
const backupPath = env('BACKUP', '/data/coordinator_backup.json');
const { devices, unknown } = loadDevices(models, z2mData, ownDb);
const codec = new ZclCodec(loadZclIndex(modelDir));
const driver = new Driver(env('HERDSMAN', '/app/node_modules/zigbee-herdsman'));
const delegate = new Delegate(codec, driver);
const interview = new Interview(codec, driver, models, delegate);

const byNetworkAddress = new Map<number, DeviceRecord>(devices.map((d) => [d.networkAddress, d]));
const tagStore = new TagStore(env('DDSR_TAGS_FILE', '/data/ddsr-tags.json'));
const find = (name: string): DeviceRecord | undefined => devices.find((d) => d.friendlyName === name || d.ieee === name);

function values(object: EObject): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of new Set((object.eClass() as EClass).getEAllAttributes().toArray() as EAttribute[])) {
    // Only values that were actually reported or set; defaults would read as real measurements.
    if (!object.eIsSet(a)) continue;
    const v = object.eGet(a);
    if (v !== undefined && v !== null) out[a.getName()!] = typeof v === 'object' && 'getName' in (v as object) ? (v as any).getName() : v;
  }
  return out;
}

function state(device: DeviceRecord): Record<string, unknown> {
  const eClass = device.object.eClass() as EClass;
  return {
    model: eClass.getName(),
    capabilities: (eClass.getEAllSuperTypes().toArray() as EClass[]).filter((s) => s.getEPackage() === models.zigbee).map((s) => s.getName()),
    operations: [...new Set((eClass.getEAllOperations().toArray() as any[]).map((o) => o.getName()))],
    state: values(device.object),
  };
}

// The network object (zigbee.ecore Network). Its operations name, in the zigbee.driver
// annotation, the function of `networkCalls` that carries them out.
const networkClass = models.zigbee.getEClassifier('Network') as EClass;
const network = models.zigbee.getEFactoryInstance().create(networkClass);
const setNetwork = (feature: string, value: unknown): void => {
  const f = networkClass.getEStructuralFeature(feature)!;
  if (value === undefined) network.eUnset(f); else network.eSet(f, value);
};
const backup = readBackup(backupPath);
setNetwork('panId', backup.panId);
setNetwork('channel', backup.channel);
setNetwork('deviceCount', devices.length);

let joinTimer: ReturnType<typeof setTimeout> | undefined;
const networkCalls: Record<string, (args: Record<string, any>) => Promise<void>> = {
  permitJoin: async ({ seconds }) => {
    const s = Math.max(0, Math.min(254, Math.round(Number(seconds ?? 120))));
    await driver.permitJoin(s);
    clearTimeout(joinTimer);
    if (s === 0) { setNetwork('joinOpenUntil', undefined); return; }
    setNetwork('joinOpenUntil', new Date(Date.now() + s * 1000).toISOString());
    // The coordinator closes the network by itself when the time is up.
    joinTimer = setTimeout(() => { setNetwork('joinOpenUntil', undefined); console.log('network closed for joining'); }, s * 1000);
    console.log(`network open for joining for ${s} s`);
  },
};

async function invokeNetwork(operationName: string, body: Record<string, any>): Promise<void> {
  const operation = (networkClass.getEAllOperations().toArray() as EOperation[]).find((o) => o.getName() === operationName);
  const call = (operation as any)?.getEAnnotation('zigbee.driver')?.getDetails()?.getByKey('call');
  if (!operation || !networkCalls[call]) throw new Error(`Network has no operation ${operationName}`);
  const args: Record<string, any> = {};
  for (const p of operation.getEParameters().toArray() as any[]) args[p.getName()] = body[p.getName()];
  await networkCalls[call](args);
}

// Joins are handled one after the other; an interview talks to one device at a time.
let joins: Promise<void> = Promise.resolve();
function onJoin(ieee: string, nwk: number): void {
  joins = joins.then(() => handleJoin(ieee, nwk)).catch((e) => console.warn(`join of ${ieee}: ${(e as Error).message}`));
}

async function handleJoin(ieee: string, nwk: number): Promise<void> {
  const known = devices.find((d) => d.ieee === ieee);
  if (known) {
    // A rejoin: the device may have a new network address.
    if (known.networkAddress !== nwk) {
      byNetworkAddress.delete(known.networkAddress);
      known.networkAddress = nwk;
      known.object.eSet((known.object.eClass() as EClass).getEStructuralFeature('networkAddress')!, nwk);
      byNetworkAddress.set(nwk, known);
    }
    console.log(`device rejoined: ${known.friendlyName} (0x${nwk.toString(16)})`);
    return;
  }
  console.log(`device joined: ${ieee} (0x${nwk.toString(16)}), interviewing`);
  setNetwork('lastJoin', `${ieee}: interviewing`);
  let result;
  try {
    result = await interview.run(ieee, nwk);
  } catch (error) {
    setNetwork('lastJoin', `${ieee}: interview failed (${(error as Error).message}); wake the device and pair again`);
    throw error;
  }
  storeDevice(ownDb, result.stored);
  const { device, stored, problems } = result;
  if (!device) {
    setNetwork('lastJoin', `${ieee}: model ${stored.modelId ?? '?'} (${stored.manufName ?? '?'}) is not in the catalog`);
    console.warn(`device ${ieee}: model id ${stored.modelId} not in the catalog; stored, offered once the catalog has it`);
    return;
  }
  devices.push(device);
  byNetworkAddress.set(device.networkAddress, device);
  setNetwork('deviceCount', devices.length);
  const name = (device.object.eClass() as EClass).getName();
  setNetwork('lastJoin', `${ieee}: ${name} (${stored.modelId})${problems.length ? `, setup incomplete: ${problems.join('; ')}` : ', ready'}`);
  console.log(`device paired: ${ieee} as ${name}${problems.length ? `; setup problems: ${problems.join('; ')}` : ''}`);
  delegate.refresh(device).catch(() => { /* sleeping devices do not answer */ });
  publishDdsr();
}

delegate.onChange = (device, attribute, value) => console.log(`${device.friendlyName}: ${attribute} = ${JSON.stringify(value)}`);

// Every user action as an ActionEvent of zigbee.ecore, broadcast on the device's ActionSource.actions.
const broadcasts = new Broadcasts('zigbee-runtime');
const zigbeeClass = (name: string): EClass => models.zigbee.getEClassifier(name) as EClass;
const actionOperation = (zigbeeClass('ActionSource').getEOperations().toArray() as EOperation[]).find((o) => o.getName() === 'actions')!.getName()!;
const make = (className: string, values: Record<string, unknown>): EObject => {
  const eClass = zigbeeClass(className);
  const object = models.zigbee.getEFactoryInstance().create(eClass);
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const feature = eClass.getEStructuralFeature(name)!;
    if (feature.isMany()) for (const v of value as unknown[]) (object.eGet(feature) as any).add(v);
    else object.eSet(feature, value);
  }
  return object;
};
delegate.onAction = (device, received) => {
  const event = make('ActionEvent', {
    device: device.ieee, action: received.action, cluster: received.cluster, endpoint: received.endpoint, time: new Date(),
    parameters: Object.entries(received.payload).map(([name, value]) => make('ActionParameter', {
      name, value: typeof value === 'object' ? JSON.stringify(value) : String(value),
    })),
  });
  const sent = broadcasts.emit(`zigbee:${device.ieee}`, actionOperation, event);
  console.log(`${device.friendlyName}: action ${received.cluster}.${received.action} ${JSON.stringify(received.payload)}${sent ? ' (broadcast)' : ''}`);
};

console.log(`models loaded: ${devices.length} devices from the Zigbee2MQTT database${unknown.length ? `, not in catalog: ${unknown.join(', ')}` : ''}`);
const result = await driver.start({
  port: env('ZIGBEE_PORT', '/dev/ttyUSB0'),
  backupPath,
  onFrame: (f) => {
    const device = byNetworkAddress.get(f.networkAddress);
    if (!device) return console.log(`frame from unknown device 0x${f.networkAddress.toString(16)} on cluster 0x${f.clusterId.toString(16)}`);
    delegate.handle(device, f.clusterId, f.bytes, f.linkquality, f.endpoint);
  },
  onJoin,
  onLeave: (ieee) => console.log(`device left: ${ieee}`),
});
console.log(`network ${result}`);
setNetwork('coordinatorIeeeAddress', await driver.coordinatorIeee());

for (const device of devices) delegate.refresh(device).catch(() => { /* sleeping devices do not answer */ });

const server = createServer(async (req, res) => {
  // Browsers (e.g. the DDSR UI) call this API from another origin.
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const reply = (status: number, body: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 1));
  };
  try {
    const parts = decodeURIComponent(new URL(req.url!, 'http://x').pathname).split('/').filter(Boolean);
    let body: any = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    }
    if (req.method === 'GET' && parts.length === 0) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(readFileSync(new URL('./pairing.html', import.meta.url)));
      return;
    }
    if (req.method === 'GET' && parts[0] === 'devices' && parts.length === 1) {
      return reply(200, Object.fromEntries(devices.map((d) => [d.friendlyName, state(d)])));
    }
    if (req.method === 'GET' && parts[0] === 'tags' && parts.length === 1) return reply(200, tagStore.all());
    if (parts[0] === 'devices' && parts.length === 3 && parts[2] === 'tags') {
      const device = find(parts[1]);
      if (!device) return reply(404, { error: `unknown device ${parts[1]}` });
      if (req.method === 'GET') return reply(200, await tagStatus(device));
      if (req.method === 'PUT') {
        let tags: string[];
        try { tags = tagPaths(body?.tags); } catch (error) { return reply(400, { error: (error as Error).message }); }
        tagStore.set(device.ieee, tags);
        console.log(`tags of ${device.ieee}: ${tags.join(', ') || '(none)'}`);
        publishDdsr();
        return reply(200, { tags });
      }
    }
    if (parts[0] === 'devices' && parts.length >= 2) {
      const device = find(parts[1]);
      if (!device) return reply(404, { error: `unknown device ${parts[1]}` });
      if (req.method === 'GET') return reply(200, state(device));
      if (parts[2] === 'refresh') { await delegate.refresh(device); return reply(200, state(device)); }
      await delegate.invoke(device, parts[2], body);
      return reply(200, { ok: true });
    }
    if (parts[0] === 'network') {
      if (req.method === 'GET' && parts.length === 1) return reply(200, { model: networkClass.getName(), state: values(network) });
      if (req.method === 'POST' && parts.length === 2) { await invokeNetwork(parts[1], body); return reply(200, { ok: true, state: values(network) }); }
    }
    if (req.method === 'POST' && parts[0] === 'permit-join') {
      await invokeNetwork('permitJoin', body);
      return reply(200, { ok: true, state: values(network) });
    }
    reply(404, { error: 'not found' });
  } catch (error) {
    reply(500, { error: (error as Error).message });
  }
});
const port = Number(env('HTTP_PORT', '8090'));
server.listen(port, () => console.log(`HTTP API on port ${port}`));

// DDSR: register once the API answers; withdraw before it goes down.
let publishing: Promise<void> = Promise.resolve();
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let registration: DdsrRegistration | null = null;
if (process.env.DDSR_BROKER) {
  const access = portalFromEnv();
  const ip = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address ?? 'localhost';
  registration = new DdsrRegistration(models.zigbee, {
    broker: process.env.DDSR_BROKER, advertisedHost: env('DDSR_ADVERTISE', `http://${ip}:${port}`),
    provider: access?.clientId ?? 'zigbee-runtime', requestor: access?.clientId ?? 'zigbee-runtime', mqtt: process.env.DDSR_MQTT || undefined,
    payloadModel: readFileSync(join(modelDir, 'zigbee.ecore'), 'utf8'),
    bearer: new Bearer(access), issuer: access?.issuer, audience: access?.audience,
  });
  if (access) console.log(`DDSR: registering as client ${access.clientId} at ${process.env.DDSR_BROKER}`);
  publishDdsr();
}

// Publishes devices and network; called again after a device was paired. Runs are queued,
// and the broker may come up later (or be unreachable for a while): retry until it takes them.
function publishDdsr(): void {
  if (!registration) return;
  clearTimeout(retryTimer);
  publishing = publishing.then(() => registration!.publish(devices, network, (ieee) => tagStore.get(ieee))
    .then(async (r) => {
      console.log(`DDSR: ${r.implementations} implementations registered, contracts ${r.contracts.join(', ')}`);
      await broadcasts.serve(registration!.messaging);
      if (registration!.messaging.size) console.log(`DDSR messaging: ${registration!.messaging.size} implementations broadcast over ${process.env.DDSR_MQTT}`);
    })
    .catch((e) => {
      console.warn(`DDSR registration failed, retrying in 30 s: ${(e as Error).message}`);
      retryTimer = setTimeout(publishDdsr, 30000);
    }));
}

/** What the tag service of the broker made of the tags of a device: carried (with origin) and requested. */
async function tagStatus(device: DeviceRecord): Promise<Record<string, unknown>> {
  const broker = process.env.DDSR_BROKER;
  const asked = tagStore.get(device.ieee);
  if (!broker || !registration) return { ieee: device.ieee, asked, broker: false };
  const contract = registration.contractsOf(device)[0];
  if (!contract) return { ieee: device.ieee, asked, broker: true, carried: [], requested: [] };
  const key = `${registration.providerName(`zigbee:${device.ieee}`)}/${contract}`;
  const read = (path: string) => fetchWithBearer(registration!.bearer, `${broker}${path}`, { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
  const [of, requests] = await Promise.all([read(`/tags/of?kind=implementation&key=${encodeURIComponent(key)}`), read('/tags/requests')]);
  const carried = [...of.matchAll(/<tags\b[^>]*?\bpath="([^"]*)"[^>]*>/g)].map((m) => ({
    path: m[1], origin: /\borigin="([^"]*)"/.exec(m[0])?.[1] ?? 'SOURCE',
  }));
  const requested = [...requests.matchAll(/<requests\b([^>]*)>([\s\S]*?)<\/requests>/g)]
    .filter((m) => m[2].includes(`key="${key}"`)).map((m) => /\spath="([^"]*)"/.exec(m[1])?.[1] ?? '').filter(Boolean);
  return { ieee: device.ieee, asked, broker: true, key, carried, requested: [...new Set(requested)] };
}

const shutdown = async (): Promise<void> => {
  await registration?.withdraw().catch(() => {});
  await broadcasts.stop();
  server.close();
  await driver.stop().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
