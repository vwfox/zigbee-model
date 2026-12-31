import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EClass } from '@emfts/core';
import { DdsrRegistration } from '../src/runtime/ddsr.ts';
import { loadModels } from '../src/runtime/model.ts';
import { Bearer, portalFromEnv } from '../src/runtime/portal.ts';

const root = new URL('..', import.meta.url).pathname;
const models = loadModels(join(root, 'model'), join(root, 'out/catalog-ikea.ecore'));

test('without DDSR_TOKEN_URI there is no portal access', () => {
  assert.equal(portalFromEnv({}), undefined);
});

test('the portal access reads its secret from the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-'));
  writeFileSync(join(dir, 'secret'), 'geheim\n');
  const access = portalFromEnv({
    DDSR_TOKEN_URI: 'http://portal/token', DDSR_CLIENT_ID: 'app-zigbee', DDSR_SECRET_FILE: join(dir, 'secret'),
    DDSR_ISSUER: 'http://portal/realm', DDSR_AUDIENCE: 'zigbee', DDSR_SECRET: '',
  });
  assert.deepEqual(access, {
    tokenUri: 'http://portal/token', clientId: 'app-zigbee', secret: 'geheim', issuer: 'http://portal/realm', audience: 'zigbee',
  });
  assert.throws(() => portalFromEnv({ DDSR_TOKEN_URI: 'http://portal/token', DDSR_CLIENT_ID: 'x', DDSR_SECRET_FILE: join(dir, 'none') }), /no secret/);
  assert.throws(() => portalFromEnv({ DDSR_TOKEN_URI: 'http://portal/token', DDSR_SECRET: 's' }), /DDSR_CLIENT_ID/);
});

test('in the portal: a token for the broker, a new one after 401, and the scheme in the implementation', async () => {
  const calls: { url: string; auth?: string; body?: string }[] = [];
  let tokens = 0;
  let refuseOnce = true;
  const fake = (async (url: string, init: any = {}) => {
    const auth = init.headers?.authorization;
    calls.push({ url, auth, body: init.body });
    if (url === 'http://portal/token') {
      assert.equal(auth, `Basic ${Buffer.from('app-zigbee:geheim').toString('base64')}`);
      assert.equal(init.body, 'grant_type=client_credentials&scope=ddsr-broker');
      tokens++;
      return Response.json({ access_token: `t${tokens}`, expires_in: 300 });
    }
    if (url === 'http://broker/implementations' && refuseOnce) {
      refuseOnce = false;
      return new Response('expired', { status: 401 });
    }
    if (url === 'http://broker/models') return new Response('fp', { status: 200 });
    return new Response('ok');
  }) as any;
  const original = globalThis.fetch;
  globalThis.fetch = fake;
  try {
    const networkClass = models.zigbee.getEClassifier('Network') as EClass;
    const network = models.zigbee.getEFactoryInstance().create(networkClass);
    const access = { tokenUri: 'http://portal/token', clientId: 'app-zigbee', secret: 'geheim', issuer: 'http://portal/realm', audience: 'zigbee' };
    const registration = new DdsrRegistration(models.zigbee, {
      broker: 'http://broker', advertisedHost: 'http://portal/api/zigbee/api', provider: 'app-zigbee', requestor: 'app-zigbee',
      payloadModel: readFileSync(join(root, 'model/zigbee.ecore'), 'utf8'),
      bearer: new Bearer(access, fake), issuer: access.issuer, audience: access.audience,
    });
    await registration.publish([], network);
    const broker = calls.filter((c) => c.url.startsWith('http://broker/'));
    assert.ok(broker.length > 2);
    assert.ok(broker.every((c) => c.auth?.startsWith('Bearer t')), 'every call to the broker carries a token');
    assert.equal(tokens, 2, 'the 401 fetched a second token');
    const implementation = calls.filter((c) => c.url === 'http://broker/implementations').at(-1)!;
    assert.equal(implementation.auth, 'Bearer t2');
    assert.match(implementation.body!, /BearerTokenScheme/);
    assert.match(implementation.body!, /issuer="http:\/\/portal\/realm"/);
    assert.match(implementation.body!, /audiences="zigbee"/);
    assert.match(implementation.body!, /host="http:\/\/portal\/api\/zigbee\/api"/);
    assert.match(implementation.body!, /name="app-zigbee:zigbee:network"/);
  } finally {
    globalThis.fetch = original;
  }
});

test('without a portal access the implementation has no scheme and the calls no token', async () => {
  const calls: { url: string; auth?: string; body?: string }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any = {}) => { calls.push({ url, auth: init.headers?.authorization, body: init.body }); return new Response('ok'); }) as any;
  try {
    const networkClass = models.zigbee.getEClassifier('Network') as EClass;
    const registration = new DdsrRegistration(models.zigbee, {
      broker: 'http://broker', advertisedHost: 'http://pi:8090', provider: 'zigbee-runtime', requestor: 'zigbee-runtime',
    });
    await registration.publish([], models.zigbee.getEFactoryInstance().create(networkClass));
    assert.ok(calls.every((c) => c.auth === undefined));
    const implementation = calls.find((c) => c.url === 'http://broker/implementations')!;
    assert.doesNotMatch(implementation.body!, /SecurityScheme|securitySchemes/);
  } finally {
    globalThis.fetch = original;
  }
});
