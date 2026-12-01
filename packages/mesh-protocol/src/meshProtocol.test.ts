import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MeshNodeRouter,
  createAckPacket,
  decodeSmsFallback,
  derivePairingSessionKeys,
  encodeSmsFallback,
  generateEphemeralX25519KeyPair,
  sealMeshPacket,
} from './index.js';

describe('@jeevmesh/mesh-protocol', () => {
  it('completes authenticated X25519 pairing, multi-hop forwarding, duplicate suppression, and ACK', () => {
    const aliceKeys = generateEphemeralX25519KeyPair();
    const bobKeys = generateEphemeralX25519KeyPair();

    const aliceSession = derivePairingSessionKeys(
      aliceKeys.privateKeyDerBase64,
      bobKeys.publicKeyDerBase64
    );
    const bobSession = derivePairingSessionKeys(
      bobKeys.privateKeyDerBase64,
      aliceKeys.publicKeyDerBase64
    );

    assert.equal(aliceSession.sasCode, bobSession.sasCode);

    const t0 = 1_796_100_000_000;
    const packet = sealMeshPacket(
      {
        clientEventId: '22222222-2222-4222-8222-222222222222',
        citizenId: 'citizen-a',
        severity: 'CRITICAL',
        summary: 'Fall detected near trailhead',
        latitude: 23.3441,
        longitude: 85.3096,
        createdAt: new Date(t0).toISOString(),
      },
      {
        packetId: 'pkt-100',
        originDeviceId: 'dev-alice',
        encryptionKey: aliceSession.encryptionKey,
        authKey: aliceSession.authKey,
        maxHops: 2,
        nowMs: t0,
      }
    );

    const relay = new MeshNodeRouter('dev-relay', bobSession.encryptionKey, bobSession.authKey);
    const hop1 = relay.receiveSosPacket(packet, t0 + 500);
    assert.equal(hop1.accepted, true);
    assert.equal(hop1.payload?.severity, 'CRITICAL');
    assert.equal(hop1.forwardPacket?.hopCount, 1);

    // Duplicate suppression on relay
    const dup = relay.receiveSosPacket(packet, t0 + 600);
    assert.equal(dup.accepted, false);
    assert.equal(dup.reason, 'DUPLICATE_PACKET');

    // Responder receives forwarded packet and returns ACK
    const responder = new MeshNodeRouter('dev-resp', bobSession.encryptionKey, bobSession.authKey);
    const hop2 = responder.receiveSosPacket(hop1.forwardPacket!, t0 + 1000);
    assert.equal(hop2.accepted, true);

    const ack = createAckPacket(
      packet,
      hop2.payload!.clientEventId,
      'dev-resp',
      'ack-777',
      bobSession.authKey,
      t0 + 1200
    );
    const relayAck = relay.receiveAckPacket(ack, t0 + 1500);
    assert.equal(relayAck.accepted, true);
  });

  it('rejects expired or tampered mesh packets', () => {
    const k1 = generateEphemeralX25519KeyPair();
    const k2 = generateEphemeralX25519KeyPair();
    const s = derivePairingSessionKeys(k1.privateKeyDerBase64, k2.publicKeyDerBase64);
    const t0 = 1_796_100_000_000;

    const pkt = sealMeshPacket(
      {
        clientEventId: '33333333-3333-4333-8333-333333333333',
        citizenId: 'c1',
        severity: 'HIGH',
        summary: 'Alert',
        createdAt: new Date(t0).toISOString(),
      },
      {
        packetId: 'pkt-exp',
        originDeviceId: 'dev-1',
        encryptionKey: s.encryptionKey,
        authKey: s.authKey,
        ttlMs: 1000,
        nowMs: t0,
      }
    );

    const router = new MeshNodeRouter('dev-2', s.encryptionKey, s.authKey);
    const expired = router.receiveSosPacket(pkt, t0 + 5000);
    assert.equal(expired.accepted, false);
    assert.equal(expired.reason, 'Mesh packet expired');

    const tampered = { ...pkt, maxHops: 6 };
    const badMac = router.receiveSosPacket(tampered, t0 + 500);
    assert.equal(badMac.accepted, false);
    assert.equal(badMac.reason, 'Mesh packet MAC verification failed');
  });

  it('encodes and decodes single-segment 160-char SMS fallback payloads', () => {
    const sms = encodeSmsFallback({
      clientEventId: '44444444-4444-4444-8444-444444444444',
      severity: 'CRITICAL',
      latitude: 23.344123,
      longitude: 85.309612,
      unixSeconds: 1796100000,
      shortNote: 'SOS help needed near sector 4',
    });

    assert.ok(sms.length <= 160);
    const decoded = decodeSmsFallback(sms);
    assert.equal(decoded.severity, 'CRITICAL');
    assert.equal(decoded.shortEventId, '444444444444');
    assert.equal(decoded.shortNote, 'SOS help needed near sector 4');
  });
});
