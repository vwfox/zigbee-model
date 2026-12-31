/**
 * Serves the BROADCAST operations of the published implementations over
 * Gecko Messaging: one MqttOperationServer (@ddsr/transport-mqtt) per
 * MessagingFlavor that DdsrRegistration built. The server publishes every
 * value on the operation's topic as a CloudEvent with a DDSR
 * ServiceInvocationResult (XMI) inside, the way a Java provider does.
 *
 * Nothing here knows an operation by name: a broadcast is fed by
 * emit(implementationId, operation, value) and every operation of a flavor
 * gets a feed.
 */
import type { MessagingFlavor, MessagingOperationFlavor } from '@ddsr/model';
import { toArray } from '@ddsr/client';
import { MqttOperationServer, type OperationHandlers } from '@ddsr/transport-mqtt';
import { hostname } from 'node:os';

/** The values of one broadcast waiting to be sent, and the sender waiting for them. */
interface Feed {
  queue: unknown[];
  wake?: () => void;
  closed: boolean;
}

/** Values kept for a broadcast whose server is not connected yet; older ones are dropped. */
const MAX_QUEUED = 100;

export class Broadcasts {
  private readonly servers = new Map<string, { server: MqttOperationServer; feeds: Map<string, Feed> }>();
  private readonly log: (message: string) => void;
  private readonly origin: string;

  constructor(origin: string, log: (message: string) => void = console.log) {
    this.origin = origin;
    this.log = log;
  }

  /** Replaces all servers by one per given flavor (after a new publish). */
  async serve(flavors: Map<string, MessagingFlavor>): Promise<void> {
    await this.stop();
    for (const [id, flavor] of flavors) {
      const feeds = new Map<string, Feed>();
      const handlers: OperationHandlers = {};
      for (const of of toArray<MessagingOperationFlavor>(flavor.operationFlavors)) {
        const operation = of.operation?.name ?? of.name;
        if (!operation) continue;
        const feed: Feed = { queue: [], closed: false };
        feeds.set(operation, feed);
        handlers[operation] = (async function* () {
          while (!feed.closed) {
            while (feed.queue.length) yield feed.queue.shift();
            await new Promise<void>((resolve) => { feed.wake = resolve; });
            feed.wake = undefined;
          }
        }) as never;
      }
      const server = new MqttOperationServer(flavor, handlers, {
        // unique per host: in a container the pid is always 1, and two runtimes with one id push each other off the broker
        clientId: `${this.origin}-${hostname()}-${id.replace(/[^A-Za-z0-9]+/g, '-')}-${process.pid}`,
        originLabel: this.origin,
        log: (m) => this.log(`messaging ${id}: ${m}`),
      });
      this.servers.set(id, { server, feeds });
      try {
        await server.start();
      } catch (error) {
        this.log(`messaging ${id}: cannot connect to ${toArray<string>(flavor.brokers).join(', ')}: ${(error as Error).message}`);
      }
    }
  }

  /** Sends one value of a broadcast; dropped when the implementation has no such broadcast. */
  emit(implementationId: string, operation: string, value: unknown): boolean {
    const feed = this.servers.get(implementationId)?.feeds.get(operation);
    if (!feed) return false;
    feed.queue.push(value);
    if (feed.queue.length > MAX_QUEUED) feed.queue.shift();
    feed.wake?.();
    return true;
  }

  async stop(): Promise<void> {
    const servers = [...this.servers.values()];
    this.servers.clear();
    for (const { server, feeds } of servers) {
      for (const feed of feeds.values()) { feed.closed = true; feed.wake?.(); }
      await server.stop().catch(() => {});
    }
  }
}
