/**
 * zigbee-herdsman as a pure driver: serial link, EZSP, network management.
 * ZCL frames are built and parsed by our codec; herdsman only carries bytes.
 *
 * Network parameters are taken from the coordinator backup and nothing else.
 * Config and backup can therefore never disagree, and the adapter resumes the
 * existing network instead of forming a new one (which would orphan every
 * paired device).
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Backup {
  panId: number;
  extendedPanId: number[];
  channel: number;
  networkKey: number[];
}

export function readBackup(path: string): Backup {
  const b = JSON.parse(readFileSync(path, 'utf8'));
  const bytes = (hex: string): number[] => hex.match(/../g)!.map((h) => parseInt(h, 16));
  return {
    panId: parseInt(b.pan_id, 16),
    extendedPanId: bytes(b.extended_pan_id),
    channel: b.channel,
    networkKey: bytes(b.network_key.key),
  };
}

/** The part of herdsman's Zcl.Frame that the adapter reads when sending. */
export interface OutgoingFrame {
  bytes: Uint8Array;
  clusterId: number;
  sequence: number;
  disableDefaultResponse: boolean;
  /** Command id of the expected response (e.g. readRsp), if one is awaited. */
  responseId?: number;
}

export interface IncomingFrame {
  clusterId: number;
  networkAddress: number;
  endpoint: number;
  groupId: number;
  linkquality: number;
  bytes: Uint8Array;
}

export class Driver {
  private adapter: any;
  private zdo: any;
  private readonly herdsman: string;

  constructor(herdsmanDir: string) {
    this.herdsman = herdsmanDir;
  }

  async start(options: { port: string; backupPath: string; onFrame: (f: IncomingFrame) => void; onJoin: (ieee: string, nwk: number) => void; onLeave: (ieee: string | undefined) => void }): Promise<string> {
    const require = createRequire(import.meta.url);
    // herdsman logs every frame at debug level to the console by default; keep info and above.
    const { setLogger } = require(join(this.herdsman, 'dist/utils/logger.js'));
    setLogger({
      debug: () => {},
      info: (m: unknown, ns: string) => console.log(`[${ns}] ${typeof m === 'function' ? m() : m}`),
      warning: (m: unknown, ns: string) => console.warn(`[${ns}] ${typeof m === 'function' ? m() : m}`),
      error: (m: unknown, ns: string) => console.error(`[${ns}] ${typeof m === 'function' ? m() : m}`),
    });
    const { Adapter } = require(join(this.herdsman, 'dist/adapter/adapter.js'));
    this.zdo = require(join(this.herdsman, 'dist/zspec/zdo/index.js'));
    const backup = readBackup(options.backupPath);
    this.adapter = await Adapter.create(
      { panID: backup.panId, extendedPanID: backup.extendedPanId, channelList: [backup.channel], networkKey: backup.networkKey, networkKeyDistribute: false },
      { path: options.port, adapter: 'ember', baudRate: 115200, rtscts: false },
      options.backupPath,
      { disableLED: false },
    );
    const result = await this.adapter.start();
    if (result !== 'resumed') {
      // Not fatal for the network (the backup was used), but worth a loud note.
      console.warn(`adapter start result: ${result} (expected resumed)`);
    }
    this.adapter.on('zclPayload', (p: any) => {
      if (typeof p.address !== 'number') return;
      options.onFrame({ clusterId: p.clusterID, networkAddress: p.address, endpoint: p.endpoint, groupId: p.groupID, linkquality: p.linkquality, bytes: new Uint8Array(p.data) });
    });
    this.adapter.on('deviceJoined', (p: any) => options.onJoin(p.ieeeAddr, p.networkAddress));
    this.adapter.on('deviceLeave', (p: any) => options.onLeave(p.ieeeAddr));
    return result;
  }

  async stop(): Promise<void> {
    await this.adapter?.stop();
  }

  /** Opens (seconds > 0) or closes (0) the whole network for joining; Zigbee allows at most 254 s. */
  async permitJoin(seconds: number): Promise<void> {
    await this.adapter.permitJoin(Math.max(0, Math.min(254, Math.round(seconds))));
  }

  async coordinatorIeee(): Promise<string> {
    return this.adapter.getCoordinatorIEEE();
  }

  /**
   * Sends a ZDO request, e.g. zdoRequest(ieee, nwk, 'ACTIVE_ENDPOINTS_REQUEST', nwk), and
   * resolves with the response payload. Arguments are those of herdsman's Zdo.Buffalo.buildRequest.
   */
  async zdoRequest(ieee: string, networkAddress: number, request: string, ...args: unknown[]): Promise<any> {
    const clusterId = this.zdo.ClusterId[request];
    if (clusterId === undefined) throw new Error(`unknown ZDO request ${request}`);
    const payload = this.zdo.Buffalo.buildRequest(this.adapter.hasZdoMessageOverhead, clusterId, ...args);
    const response = await this.adapter.sendZdo(ieee, networkAddress, clusterId, payload, false);
    if (!this.zdo.Buffalo.checkStatus(response)) throw new Error(`${request}: ZDO status ${response[0]}`);
    return response[1];
  }

  /** Sends a frame; resolves with the raw response frame when one is awaited. */
  async send(ieee: string, networkAddress: number, endpoint: number, frame: OutgoingFrame, timeoutMs = 10000): Promise<Uint8Array | undefined> {
    const zclFrame = {
      command: { response: frame.responseId },
      header: { frameControl: { disableDefaultResponse: frame.disableDefaultResponse }, transactionSequenceNumber: frame.sequence },
      cluster: { ID: frame.clusterId },
      toBuffer: () => Buffer.from(frame.bytes),
    };
    const response = await this.adapter.sendZclFrameToEndpoint(ieee, networkAddress, endpoint, zclFrame, timeoutMs, frame.responseId === undefined, false);
    return response ? new Uint8Array(response.data) : undefined;
  }
}
