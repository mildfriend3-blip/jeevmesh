import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

export interface EncryptedEnvelope {
  version: 1;
  alg: 'AES-256-GCM';
  ivBase64: string;
  tagBase64: string;
  ciphertextBase64: string;
}

export function deriveKeyFromPassphrase(passphrase: string, saltHex: string): Buffer {
  return pbkdf2Sync(passphrase, Buffer.from(saltHex, 'hex'), 120_000, 32, 'sha256');
}

export function encryptJson(payload: unknown, key: Buffer): EncryptedEnvelope {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM requires a 32-byte encryption key');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    alg: 'AES-256-GCM',
    ivBase64: iv.toString('base64'),
    tagBase64: tag.toString('base64'),
    ciphertextBase64: ciphertext.toString('base64'),
  };
}

export function decryptJson<T>(envelope: EncryptedEnvelope, key: Buffer): T {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM requires a 32-byte encryption key');
  }
  const iv = Buffer.from(envelope.ivBase64, 'base64');
  const tag = Buffer.from(envelope.tagBase64, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString('utf8')) as T;
}
