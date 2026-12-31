/**
 * Registers the Zigbee devices with a DDSR broker (eclipse-fennec/emf.services).
 *
 * Everything is derived from the models, nothing is written per capability:
 *
 * - contracts: every capability EClass of zigbee.ecore that declares state or
 *   operations becomes a ServiceInterface "zigbee.<Capability>". Its EOperations
 *   become ServiceOperations with typed parameters; an extra operation
 *   getState returns the capability itself (Parameter.eType = the EClass), so a
 *   consumer gets the state as a typed object;
 * - implementations: every device becomes a ServiceImplementation of the
 *   contracts of its capabilities, with a REST flavor pointing at this
 *   runtime's HTTP API (POST /devices/<ieee>/<operation>, GET /devices/<ieee>);
 * - the network (zigbee.ecore Network) is a contract and implementation of
 *   its own, built the same way from its EClass: pairing over DDSR;
 * - an EOperation annotated "ddsr" delivery=BROADCAST (ActionSource.actions)
 *   becomes a return value with that delivery. It is served by a MessagingFlavor
 *   on the MQTT broker (options.mqtt), not over REST: every receiver subscribes
 *   to the same stream (Gecko Messaging, CloudEvents). Without options.mqtt
 *   such operations are left out of the flavors.
 *
 * The objects are instances of the DDSR services model (@ddsr/model, the
 * package the DDSR TS client generates from services.ecore), built and
 * serialised with EMFTs; the broker gets XMI.
 */
import {
  EResourceSetImpl, URI, XMIResourceFactory,
  type EClass, type EObject, type EOperation, type EPackage,
} from '@emfts/core';
import { DDSRPackage, type MessagingFlavor } from '@ddsr/model';
import type { DeviceRecord } from './model.ts';
import { Bearer, fetchWithBearer } from './portal.ts';

const VERSION = '1.0.0';

export interface DdsrOptions {
  broker: string;            // REST root, e.g. http://localhost:8887/ddsr/rest
  advertisedHost: string;    // how consumers reach this runtime, e.g. http://192.168.60.106:8090
  provider: string;          // ServiceProvider name, one per runtime
  requestor: string;
  mqtt?: string;             // MQTT broker for BROADCAST operations, e.g. mqtt://192.168.60.106:1883
  payloadModel?: string;     // Ecore text of zigbee.ecore, handed to the broker (PUT /models) and pinned in every contract
  /** Tokens for the broker (the portal's registry); none at a broker without sign-in. */
  bearer?: Bearer;
  /** Callers need a token of this issuer (and audience): a BearerTokenScheme on every REST flavor. */
  issuer?: string;
  audience?: string;
}

/** Source annotation on an EOperation; detail "delivery" = a literal of services Delivery. */
const DDSR_ANNOTATION = 'ddsr';

export class DdsrRegistration {
  private readonly services: EPackage;
  private readonly zigbee: EPackage;
  private readonly options: DdsrOptions;
  /** Tokens for the broker; also for reading its tags (main.ts). */
  readonly bearer: Bearer;
  private readonly resourceSet = new EResourceSetImpl();
  private published: string[] = [];
  /** Fingerprint the broker gave the payload model; undefined when it takes no models. */
  private modelFingerprint: string | undefined;
  /** The MessagingFlavor of every implementation published last, by implementation id. */
  readonly messaging = new Map<string, MessagingFlavor>();

  constructor(zigbee: EPackage, options: DdsrOptions) {
    this.services = DDSRPackage.eINSTANCE as unknown as EPackage;
    this.zigbee = zigbee;
    this.options = options;
    this.bearer = options.bearer ?? new Bearer(undefined);
  }

  private create(className: string, values: Record<string, unknown>): EObject {
    const eClass = this.services.getEClassifier(className) as EClass;
    const obj = this.services.getEFactoryInstance().create(eClass);
    for (const [name, value] of Object.entries(values)) {
      if (value === undefined || value === null) continue;
      const feature = eClass.getEStructuralFeature(name);
      if (!feature) throw new Error(`${className} has no feature ${name}`);
      if (feature.isMany()) for (const v of value as unknown[]) (obj.eGet(feature) as any).add(v);
      else if (feature.getEType()?.eClass().getName() === 'EEnum') {
        obj.eSet(feature, (feature.getEType() as any).getEEnumLiteral(value as string)?.getInstance?.() ?? (feature.getEType() as any).getEEnumLiteral(value as string));
      } else obj.eSet(feature, value);
    }
    return obj;
  }

  private documentation(element: any): string | undefined {
    return element.getEAnnotation?.('http://www.eclipse.org/emf/2002/GenModel')?.getDetails()?.getByKey('documentation') ?? undefined;
  }

  /** Capabilities of zigbee.ecore that a device can offer as a service. */
  private capabilities(): EClass[] {
    const capability = this.zigbee.getEClassifier('Capability') as EClass;
    return (this.zigbee.getEClassifiers().toArray() as any[]).filter((c) => c.eClass().getName() === 'EClass'
      && c !== capability && c.getEAllSuperTypes().contains(capability)
      && (c.getEOperations().size() > 0 || c.getEAttributes().size() > 0)) as EClass[];
  }

  /** How the value of an operation arrives, from its "ddsr" annotation; VALUE when it says nothing. */
  private delivery(op: EOperation): string {
    return (op as any).getEAnnotation?.(DDSR_ANNOTATION)?.getDetails()?.getByKey('delivery') ?? 'VALUE';
  }

  private isBroadcast(operation: EObject): boolean {
    const value = operation.eGet(operation.eClass().getEStructuralFeature('returnValue')!) as EObject | null;
    const delivery = value?.eGet(value.eClass().getEStructuralFeature('delivery')!);
    return String((delivery as any)?.getName?.() ?? delivery ?? '') === 'BROADCAST';
  }

  /** ServiceInterface for one capability, built from its EOperations. */
  private contract(capability: EClass): EObject {
    const operations = (capability.getEOperations().toArray() as EOperation[]).map((op) => this.create('ServiceOperation', {
      name: op.getName(),
      description: this.documentation(op),
      parameters: (op.getEParameters().toArray() as any[]).map((p, index) => this.create('Parameter', {
        name: p.getName(), index, type: p.getEType()?.getName(), eType: p.getEType(),
      })),
      returnValue: op.getEType() ? this.create('Parameter', {
        name: 'value', type: op.getEType()!.getName(), eType: op.getEType(), delivery: this.delivery(op),
        upperBound: this.delivery(op) === 'VALUE' ? undefined : -1,
      }) : undefined,
    }));
    operations.push(this.create('ServiceOperation', {
      name: 'getState',
      description: `Current ${capability.getName()} state of the device.`,
      returnValue: this.create('Parameter', { name: 'state', type: capability.getName(), eType: capability }),
    }));
    // The contract pins the payload model its slots are typed with, so a consumer can fetch it (GET /models).
    const models = this.modelFingerprint
      ? [this.create('ModelReference', { nsURI: this.zigbee.getNsURI(), fingerprint: this.modelFingerprint })]
      : undefined;
    return this.create('ServiceInterface', {
      name: `zigbee.${capability.getName()}`, version: VERSION, description: this.documentation(capability), operations, models,
    });
  }

  private serialise(roots: EObject[]): string {
    const resource = new XMIResourceFactory().createResource(URI.createURI(`ddsr-${Date.now()}.xmi`));
    this.resourceSet.getResources().add(resource);
    for (const root of roots) resource.getContents().add(root);
    // eType references to our capability classes would be written relative to the local
    // file (zigbee.ecore#//OnOff), which the broker refuses to resolve. Packages are referred
    // to by namespace URI across processes.
    const xml = ((resource as any).saveToString() as string)
      .replaceAll(`"zigbee.ecore#`, `"${this.zigbee.getNsURI()}#`);
    this.resourceSet.getResources().remove(resource);
    return xml;
  }

  private async post(path: string, body: string): Promise<string> {
    const response = await fetchWithBearer(this.bearer, this.options.broker + path, {
      method: 'POST', body, headers: { 'content-type': 'application/xml', 'x-ddsr-requestor': this.options.requestor },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
    return text;
  }

  /**
   * One ServiceImplementation in a provider of its own: a REST flavor below basePath for
   * the operations that answer, and a MessagingFlavor for those that broadcast.
   */
  private implementation(name: string, id: string, description: string, interfaces: EObject[], basePath: string, properties: Record<string, string>, tags: string[] = []): string {
    const nameOf = (o: EObject): string => o.eGet(o.eClass().getEStructuralFeature('name')!) as string;
    const operations = interfaces.flatMap((iface) => ((iface.eGet(iface.eClass().getEStructuralFeature('operations')!) as any).toArray() as EObject[])
      .map((op) => ({ key: `${nameOf(iface)}.${nameOf(op)}`, op })));
    const operationFlavors = operations.filter(({ op }) => !this.isBroadcast(op)).map(({ key, op }) => {
      const opName = nameOf(op);
      return this.create('RestOperationFlavor', {
        name: key,
        operation: op,
        method: opName === 'getState' ? 'GET' : 'POST',
        path: opName === 'getState' ? '' : `/${opName}`,
        consumes: ['application/json'], produces: ['application/json'],
      });
    });
    const flavors = [this.create('RestFlavor', {
      name: 'rest', kind: 'REST', host: this.options.advertisedHost, basePath, operationFlavors, securitySchemes: this.securitySchemes(),
    })];
    const broadcasts = operations.filter(({ op }) => this.isBroadcast(op));
    if (broadcasts.length && this.options.mqtt) {
      // Topic of an operation: <channel>/<operation>, e.g. ddsr/rpc/zigbee/0x4c5b.../actions
      const flavor = this.create('MessagingFlavor', {
        name: 'mqtt', kind: 'MQTT', brokers: [this.options.mqtt],
        channel: `ddsr/rpc/${id.replace(/:/g, '/').replace(/[^A-Za-z0-9._/-]+/g, '_')}`,
        operationFlavors: broadcasts.map(({ key, op }) => this.create('MessagingOperationFlavor', { name: key, operation: op })),
      });
      flavors.push(flavor);
      this.messaging.set(id, flavor as unknown as MessagingFlavor);
    }
    const implementation = this.create('ServiceImplementation', {
      name, version: VERSION, description, implementationId: id, serviceInterfaces: interfaces,
      flavors,
      properties: Object.entries({ 'ddsr.provider.lang': 'typescript', ...properties })
        .map(([k, v]) => this.create('StringProperty', { name: k, value: v })),
      // Only a request: the tag service of the broker gives a tag that exists and is self-assignable
      // at once, and files every other one for an administrator (emf.services docs/TAGS.md).
      tags: tags.length ? tags : undefined,
    });
    const provider = this.create('ServiceProvider', { name: this.providerName(id), version: VERSION, implementations: [implementation] });
    return this.serialise([provider, ...interfaces]);
  }

  /** Behind the portal's gateway: callers bring a token of its sign-in, for this application. */
  private securitySchemes(): EObject[] | undefined {
    if (!this.options.issuer) return undefined;
    return [this.create('BearerTokenScheme', {
      name: 'portal', issuer: this.options.issuer, audiences: this.options.audience ? [this.options.audience] : undefined,
    })];
  }

  /** The ServiceProvider name of an implementation id; with a contract name the key of the implementation at the tag service. */
  providerName(id: string): string {
    return `${this.options.provider}:${id}`;
  }

  /** The contract names a device offers (zigbee.<Capability>). */
  contractsOf(device: DeviceRecord): string[] {
    const eClass = device.object.eClass() as EClass;
    return this.capabilities().filter((c) => eClass.getEAllSuperTypes().contains(c)).map((c) => `zigbee.${c.getName()}`);
  }

  /**
   * Puts the contracts into the catalog and publishes one implementation per device,
   * plus the network itself (contract zigbee.Network: pairing). Republishing replaces
   * everything published before, so a newly paired device is offered by calling this again.
   */
  async publish(devices: DeviceRecord[], network?: EObject, tagsOf: (ieee: string) => string[] = () => []): Promise<{ contracts: string[]; implementations: number }> {
    await this.withdraw();
    this.messaging.clear();
    if (this.options.payloadModel) this.modelFingerprint = await this.handInModel(this.options.payloadModel);
    const capabilities = this.capabilities();
    for (const capability of capabilities) await this.post('/catalog', this.serialise([this.contract(capability)]));

    const bodies: string[] = [];
    if (network) {
      const networkClass = network.eClass() as EClass;
      const contract = this.contract(networkClass);
      await this.post('/catalog', this.serialise([this.contract(networkClass)]));
      bodies.push(this.implementation(`${this.options.provider} network`, 'zigbee:network', 'Zigbee network: pairing of new devices',
        [contract], '/network', {}));
    }
    // The broker takes one implementation per call, and implementations sharing a provider
    // confuse lookup (a consumer gets the provider's first one), so each device is its own
    // provider. Contract and implementation travel in one document: flavors refer to operations.
    for (const device of devices) {
      const eClass = device.object.eClass() as EClass;
      const interfaces = capabilities.filter((c) => eClass.getEAllSuperTypes().contains(c)).map((c) => this.contract(c));
      bodies.push(this.implementation(device.friendlyName, `zigbee:${device.ieee}`, `${eClass.getName()} (${device.modelId})`,
        interfaces, `/devices/${device.ieee}`,
        { 'zigbee.ieeeAddress': device.ieee, 'zigbee.model': eClass.getName()!, 'zigbee.modelId': device.modelId }, tagsOf(device.ieee)));
    }
    for (const body of bodies) {
      await this.post('/implementations', body);
      this.published.push(body);
    }
    return {
      contracts: [...(network ? [`zigbee.${network.eClass().getName()}`] : []), ...capabilities.map((c) => `zigbee.${c.getName()}`)],
      implementations: this.published.length,
    };
  }

  /** PUT /models: the broker keeps the Ecore and answers its fingerprint; undefined when it takes no models. */
  private async handInModel(ecore: string): Promise<string | undefined> {
    const response = await fetchWithBearer(this.bearer, `${this.options.broker}/models`, {
      method: 'PUT', body: ecore, headers: { 'content-type': 'application/xml', accept: 'text/plain' },
    });
    if (response.status === 404 || response.status === 405) return undefined;
    const text = await response.text();
    if (!response.ok) throw new Error(`/models: HTTP ${response.status} ${text.slice(0, 300)}`);
    return text.trim();
  }

  /** Withdraws what publish() registered; call before the HTTP API goes down. */
  async withdraw(): Promise<void> {
    const bodies = this.published;
    this.published = [];
    for (const body of bodies) await this.post('/implementations/withdraw', body).catch(() => {});
  }
}
