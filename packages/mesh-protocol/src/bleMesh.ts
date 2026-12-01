import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  createPublicKey,
  createPrivateKey,
  timingSafeEqual,
} from 'node:crypto';
import type { IncidentSeverity } from '@jeevmesh/shared';

export interface BleDeviceDescriptor {
  deviceId: string;
  localName: string;
  rssi: number;
  serviceUuid: string;
  transportOrigin: 'HARDWARE_GATT' | 'SIMULATED_BLE_LINK';
  lastSeenAtMs: number;
}

export interface PairingKeyPair {
  publicKeyDerBase64: string;
  privateKeyDerBase64: string;
}

export interface PairedSessionKeys {
  encryptionKey: Buffer; // 32 bytes AES-256-GCM
  authKey: Buffer; // 32 bytes HMAC-SHA256
  sasCode: string; // 6-digit numeric comparison code
}

export interface SosMeshPayload {
  clientEventId: string;
  citizenId: string;
  severity: IncidentSeverity;
  summary: string;
  latitude?: number;
  longitude?: number;
  createdAt: string;
}

export interface EncryptedMeshPacket {
  version: 1;
  kind: 'SOS_ALERT';
  packetId: string;
  originDeviceId: string;
  senderDeviceId: string;
  hopCount: number;
  maxHops: number;
  issuedAtMs: number;
  expiresAtMs: number;
  nonceBase64: string;
  ivBase64: string;
  tagBase64: string;
  ciphertextBase64: string;
  macHex: string;
}

export interface MeshAckPacket {
  version: 1;
  kind: 'SOS_ACK';
  ackId: string;
  packetId: string;
  clientEventId: string;
  responderDeviceId: string;
  hopCount: number;
  maxHops: number;
  confirmedAtMs: number;
  macHex: string;
}

export const JEEVMESH_BLE_SERVICE_UUID = '7a6d0001-4a65-6576-4d65-736800000001';

export function generateEphemeralX25519KeyPair(): PairingKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return {
    publicKeyDerBase64: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    privateKeyDerBase64: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

export function derivePairingSessionKeys(
  localPrivateKeyDerBase64: string,
  remotePublicKeyDerBase64: string,
  saltInfo = 'jeevmesh-ble-pair-v1'
): PairedSessionKeys {
  const priv = createPrivateKey({
    key: Buffer.from(localPrivateKeyDerBase64, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  const pub = createPublicKey({
    key: Buffer.from(remotePublicKeyDerBase64, 'base64'),
    format: 'der',
    type: 'spki',
  });
  const sharedSecret = diffieHellman({ privateKey: priv, publicKey: pub });
  const derived = Buffer.from(
    hkdfSync('sha256', sharedSecret, Buffer.from(saltInfo, 'utf8'), Buffer.from('session'), 68)
  );
  const encryptionKey = derived.subarray(0, 32);
  const authKey = derived.subarray(32, 64);
  const sasNum = derived.readUInt32BE(64) % 1_000_000;
  return {
    encryptionKey,
    authKey,
    sasCode: sasNum.toString().padStart(6, '0'),
  };
}

function computePacketMacInput(packet: Omit<EncryptedMeshPacket, 'macHex'>): string {
  // Covers immutable origin-authenticated fields so bounded hop forwarding can increment hopCount
  return [
    packet.version,
    packet.kind,
    packet.packetId,
    packet.originDeviceId,
    packet.maxHops,
    packet.issuedAtMs,
    packet.expiresAtMs,
    packet.nonceBase64,
    packet.ivBase64,
    packet.tagBase64,
    packet.ciphertextBase64,
  ].join('|');
}

export function sealMeshPacket(
  payload: SosMeshPayload,
  opts: {
    packetId: string;
    originDeviceId: string;
    encryptionKey: Buffer;
    authKey: Buffer;
    maxHops?: number;
    ttlMs?: number;
    nowMs?: number;
  }
): EncryptedMeshPacket {
  const nowMs = opts.nowMs ?? Date.now();
  const ttlMs = opts.ttlMs ?? 15 * 60_000;
  const maxHops = Math.min(Math.max(opts.maxHops ?? 3, 1), 6);
  const iv = randomBytes(12);
  const nonce = randomBytes(12);

  const cipher = createCipheriv('aes-256-gcm', opts.encryptionKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(payload), 'utf8')),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const unsigned: Omit<EncryptedMeshPacket, 'macHex'> = {
    version: 1,
    kind: 'SOS_ALERT',
    packetId: opts.packetId,
    originDeviceId: opts.originDeviceId,
    senderDeviceId: opts.originDeviceId,
    hopCount: 0,
    maxHops,
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
    nonceBase64: nonce.toString('base64'),
    ivBase64: iv.toString('base64'),
    tagBase64: tag.toString('base64'),
    ciphertextBase64: ciphertext.toString('base64'),
  };

  const macHex = createHmac('sha256', opts.authKey)
    .update(computePacketMacInput(unsigned))
    .digest('hex');

  return { ...unsigned, macHex };
}

export function openMeshPacket(
  packet: EncryptedMeshPacket,
  encryptionKey: Buffer,
  authKey: Buffer,
  nowMs: number = Date.now()
): SosMeshPayload {
  if (nowMs > packet.expiresAtMs) {
    throw new Error('Mesh packet expired');
  }
  if (packet.issuedAtMs > nowMs + 60_000) {
    throw new Error('Mesh packet timestamp is too far in the future');
  }

  const expectedMacHex = createHmac('sha256', authKey)
    .update(computePacketMacInput(packet))
    .digest('hex');

  const expectedBuf = Buffer.from(expectedMacHex, 'hex');
  const actualBuf = Buffer.from(packet.macHex, 'hex');
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    throw new Error('Mesh packet MAC verification failed');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey,
    Buffer.from(packet.ivBase64, 'base64')
  );
  decipher.setAuthTag(Buffer.from(packet.tagBase64, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(packet.ciphertextBase64, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8')) as SosMeshPayload;
}

export function createAckPacket(
  packet: EncryptedMeshPacket,
  clientEventId: string,
  responderDeviceId: string,
  ackId: string,
  authKey: Buffer,
  nowMs: number = Date.now()
): MeshAckPacket {
  const macHex = createHmac('sha256', authKey)
    .update(`${ackId}|${packet.packetId}|${clientEventId}|${responderDeviceId}|${nowMs}`)
    .digest('hex');

  return {
    version: 1,
    kind: 'SOS_ACK',
    ackId,
    packetId: packet.packetId,
    clientEventId,
    responderDeviceId,
    hopCount: 0,
    maxHops: packet.maxHops,
    confirmedAtMs: nowMs,
    macHex,
  };
}

/**
 * Explicit bounded-hop mesh router with duplicate suppression and replay protection.
 * Does NOT assume BLE hardware creates a mesh automatically; forwarding is explicit.
 */
export class MeshNodeRouter {
  private readonly seenPacketIds = new Map<string, number>();
  private readonly seenNonces = new Map<string, number>();
  private readonly seenAckIds = new Map<string, number>();

  constructor(
    public readonly deviceId: string,
    private readonly encryptionKey: Buffer,
    private readonly authKey: Buffer
  ) {}

  private pruneExpired(nowMs: number): void {
    for (const [id, exp] of this.seenPacketIds.entries()) {
      if (nowMs > exp) this.seenPacketIds.delete(id);
    }
    for (const [nonce, exp] of this.seenNonces.entries()) {
      if (nowMs > exp) this.seenNonces.delete(nonce);
    }
  }

  receiveSosPacket(
    packet: EncryptedMeshPacket,
    nowMs: number = Date.now()
  ): {
    accepted: boolean;
    reason?: string;
    payload?: SosMeshPayload;
    forwardPacket?: EncryptedMeshPacket;
  } {
    this.pruneExpired(nowMs);

    if (this.seenPacketIds.has(packet.packetId)) {
      return { accepted: false, reason: 'DUPLICATE_PACKET' };
    }
    if (this.seenNonces.has(packet.nonceBase64)) {
      return { accepted: false, reason: 'REPLAY_NONCE' };
    }

    let payload: SosMeshPayload;
    try {
      payload = openMeshPacket(packet, this.encryptionKey, this.authKey, nowMs);
    } catch (err) {
      return {
        accepted: false,
        reason: err instanceof Error ? err.message : 'DECRYPT_FAILED',
      };
    }

    this.seenPacketIds.set(packet.packetId, packet.expiresAtMs);
    this.seenNonces.set(packet.nonceBase64, packet.expiresAtMs);

    let forwardPacket: EncryptedMeshPacket | undefined;
    if (packet.hopCount < packet.maxHops) {
      forwardPacket = {
        ...packet,
        senderDeviceId: this.deviceId,
        hopCount: packet.hopCount + 1,
      };
    }

    return { accepted: true, payload, forwardPacket };
  }

  receiveAckPacket(
    ack: MeshAckPacket,
    nowMs: number = Date.now()
  ): { accepted: boolean; forwardAck?: MeshAckPacket } {
    if (this.seenAckIds.has(ack.ackId)) {
      return { accepted: false };
    }
    const expected = createHmac('sha256', this.authKey)
      .update(`${ack.ackId}|${ack.packetId}|${ack.clientEventId}|${ack.responderDeviceId}|${ack.confirmedAtMs}`)
      .digest('hex');
    if (expected !== ack.macHex) {
      return { accepted: false };
    }

    this.seenAckIds.set(ack.ackId, nowMs + 15 * 60_000);
    const forwardAck =
      ack.hopCount < ack.maxHops ? { ...ack, hopCount: ack.hopCount + 1 } : undefined;
    return { accepted: true, forwardAck };
  }
}
