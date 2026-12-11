/**
 * Runtime without hardware: a fake driver records outgoing frames, and
 * incoming frames are fed in by hand. Checks that operations and reports go
 * through the model bindings to the right ZCL bytes and attribute values.
 *
 *   Z2M_DB_DIR=<dir with database.db> node --test test/runtime.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadZclIndex } from '../src/codec/zcl-index.ts';
import { ZclCodec } from '../src/codec/zcl-codec.ts';
import { Delegate } from '../src/runtime/delegate.ts';
import { loadDevices, loadModels } from '../src/runtime/model.ts';

const root = new URL('..', import.meta.url).pathname;
const models = loadModels(join(root, 'model'), join(root, 'out/catalog-ikea.ecore'));
const { devices, unknown } = loadDevices(models, process.env.Z2M_DB_DIR!);
const codec = new ZclCodec(loadZclIndex(join(root, 'model')));
const sent: Array<{ endpoint: number; clusterId: number; hex: string }> = [];
const fakeDriver: any = { send: async (_ieee: string, _nwk: number, endpoint: number, f: any) => { sent.push({ endpoint, clusterId: f.clusterId, hex: Buffer.from(f.bytes).toString('hex') }); } };
const delegate = new Delegate(codec, fakeDriver);
const byModel = (m: string) => devices.find((d) => (d.object.eClass() as any).getName() === m)!;
const value = (d: any, f: string) => d.object.eGet(d.object.eClass().getEStructuralFeature(f));

test('all paired devices are in the catalog', () => {
  assert.deepEqual(unknown, []);
  assert.equal(devices.length, 7);
});

test('on() sends genOnOff.on', async () => {
  sent.length = 0;
  await delegate.invoke(byModel('LED2101G4'), 'on', {});
  assert.equal(sent[0].clusterId, 6);
  assert.match(sent[0].hex, /^01..01$/);
});

test('moveToLevel maps transition seconds to tenths', async () => {
  sent.length = 0;
  await delegate.invoke(byModel('LED2101G4'), 'moveToLevel', { level: 128, transition: 1.5 });
  assert.equal(sent[0].clusterId, 8);
  assert.match(sent[0].hex, /^01..04800f00$/);
});

test('moveToColorTemp is only on the white spectrum lamp', async () => {
  sent.length = 0;
  await delegate.invoke(byModel('LED2101G4'), 'moveToColorTemp', { mired: 370, transition: 0 });
  assert.match(sent[0].hex, /^01..0a72010000$/);
  await assert.rejects(delegate.invoke(byModel('LED1623G12'), 'moveToColorTemp', { mired: 370 }));
});

test('report on genOnOff sets state', () => {
  const lamp = byModel('LED2101G4');
  delegate.handle(lamp, 6, Uint8Array.from(Buffer.from('182a0a00001001', 'hex')));
  assert.equal(value(lamp, 'state'), true);
  delegate.handle(lamp, 6, Uint8Array.from(Buffer.from('182b0a00001000', 'hex')));
  assert.equal(value(lamp, 'state'), false);
});

test('battery report is divided by two', () => {
  const sensor = byModel('E2013');
  delegate.handle(sensor, 1, Uint8Array.from(Buffer.from('182a0a2100' + '20' + 'c8', 'hex')));
  assert.equal(value(sensor, 'batteryPercentage'), 100);
});

test('door sensor status change sets alarm from bit 0', () => {
  const sensor = byModel('E2013');
  delegate.handle(sensor, 0x500, Uint8Array.from(Buffer.from('192a00010000000000', 'hex')));
  assert.equal(value(sensor, 'alarm'), true);
  delegate.handle(sensor, 0x500, Uint8Array.from(Buffer.from('192b00000000000000', 'hex')));
  assert.equal(value(sensor, 'alarm'), false);
});

test('remote command becomes lastAction', () => {
  const remote = byModel('E2201');
  delegate.handle(remote, 6, Uint8Array.from(Buffer.from('012a01', 'hex')));
  assert.equal(value(remote, 'lastAction'), 'on');
});

// ---- interview of a newly joined device -------------------------------------------------
import { Interview } from '../src/runtime/interview.ts';

function fakeJoinDriver(modelId: string, endpoints: Record<number, { in: number[]; out: number[] }>) {
  const log: { zdo: any[][]; zcl: Array<{ endpoint: number; clusterId: number; frame: any }> } = { zdo: [], zcl: [] };
  const driver: any = {
    coordinatorIeee: async () => '0xe406bffffe21632e',
    zdoRequest: async (_ieee: string, _nwk: number, request: string, ...args: any[]) => {
      log.zdo.push([request, ...args]);
      if (request === 'NODE_DESCRIPTOR_REQUEST') return { logicalType: 1 };
      if (request === 'ACTIVE_ENDPOINTS_REQUEST') return { endpointList: Object.keys(endpoints).map(Number) };
      if (request === 'SIMPLE_DESCRIPTOR_REQUEST') return { inClusterList: endpoints[args[1]].in, outClusterList: endpoints[args[1]].out };
      return {};
    },
    send: async (_ieee: string, _nwk: number, endpoint: number, f: any) => {
      const frame = codec.decode(f.clusterId, f.bytes);
      log.zcl.push({ endpoint, clusterId: f.clusterId, frame });
      const reply = (command: string, payload: any): Uint8Array => codec.encode({
        frameType: 'global', direction: 'serverToClient', disableDefaultResponse: true, manufacturerCode: null,
        sequence: frame.sequence, cluster: frame.cluster, command, payload,
      });
      if (frame.command === 'read') return reply('readRsp', [
        { attrId: 4, status: 0, dataType: 0x42, attrData: 'IKEA of Sweden' },
        { attrId: 5, status: 0, dataType: 0x42, attrData: modelId },
      ]);
      if (frame.command === 'configReport') return reply('configReportRsp', [{ status: 0, direction: 0, attrId: 0 }]);
      return undefined;
    },
  };
  return { driver, log };
}

test('interview of a new lamp: catalog class, bindings and reporting from the model', async () => {
  const { driver, log } = fakeJoinDriver('TRADFRI bulb E27 WS opal 980lm', { 1: { in: [0, 3, 6, 8, 768], out: [5, 25, 32] } });
  const interview = new Interview(codec, driver, models, new Delegate(codec, driver));
  const r = await interview.run('0x0011223344556677', 0x1234);
  assert.equal(r.problems.length, 0, r.problems.join('; '));
  assert.equal((r.device!.object.eClass() as any).getName(), 'LED1545G12');
  assert.equal(value(r.device, 'manufacturerName'), 'IKEA of Sweden');
  assert.equal(r.stored.type, 'Router');
  const bound = log.zdo.filter((z) => z[0] === 'BIND_REQUEST').map((z) => z[3]).sort((a, b) => a - b);
  assert.deepEqual(bound, [6, 8, 768]);
  for (const z of log.zdo.filter((z) => z[0] === 'BIND_REQUEST')) assert.deepEqual([z[1], z[4], z[5], z[7]], ['0x0011223344556677', 3, '0xe406bffffe21632e', 1]);
  const onOff = log.zcl.find((c) => c.frame.command === 'configReport' && c.clusterId === 6)!;
  assert.deepEqual(onOff.frame.payload.map((p: any) => [p.attrId, p.minRepIntval, p.maxRepIntval]), [[0, 10, 3600]]);
  const level = log.zcl.find((c) => c.frame.command === 'configReport' && c.clusterId === 8)!;
  assert.equal(level.frame.payload[0].repChange, 1);
});

test('interview of a remote binds its output clusters', async () => {
  const remote = devices.find((d) => (d.object.eClass() as any).getEAllSuperTypes().toArray().some((s: any) => s.getName() === 'ActionSource'));
  if (!remote) return;
  const { driver, log } = fakeJoinDriver(remote.modelId, { 1: { in: [0, 1, 3, 4096], out: [3, 4, 6, 8, 25, 4096] } });
  const r = await new Interview(codec, driver, models, new Delegate(codec, driver)).run('0x00aa223344556677', 0x2222);
  assert.ok(r.device);
  const bound = log.zdo.filter((z) => z[0] === 'BIND_REQUEST').map((z) => z[3]);
  assert.ok(bound.includes(6) && bound.includes(8), `bound ${bound}`);
  const battery = log.zcl.find((c) => c.frame.command === 'configReport' && c.clusterId === 1);
  if (battery) assert.deepEqual([battery.frame.payload[0].minRepIntval, battery.frame.payload[0].maxRepIntval], [3600, 43200]);
});

test('a model id outside the catalog is stored but not offered', async () => {
  const { driver } = fakeJoinDriver('NoSuchModel', { 1: { in: [0, 6], out: [] } });
  const r = await new Interview(codec, driver, models, new Delegate(codec, driver)).run('0x00bb223344556677', 0x3333);
  assert.equal(r.device, null);
  assert.equal(r.stored.modelId, 'NoSuchModel');
});
