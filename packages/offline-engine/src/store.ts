import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { decryptJson, encryptJson, type EncryptedEnvelope } from './crypto.js';

export interface EncryptedKVStore {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

/**
 * In-memory encrypted KV store for deterministic unit tests and ephemeral edge sessions.
 * Stores AES-256-GCM envelopes even in memory so raw records are never held in plain object maps.
 */
export class InMemoryEncryptedStore implements EncryptedKVStore {
  private readonly store = new Map<string, EncryptedEnvelope>();

  constructor(private readonly encryptionKey: Buffer) {}

  async get<T>(key: string): Promise<T | null> {
    const envelope = this.store.get(key);
    if (!envelope) return null;
    return decryptJson<T>(envelope, this.encryptionKey);
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.store.set(key, encryptJson(value, this.encryptionKey));
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async keys(): Promise<string[]> {
    return Array.from(this.store.keys());
  }
}

/**
 * File-backed encrypted KV store so Node services, CLI tools, and tests can persist
 * offline state across restarts.
 */
export class FileEncryptedStore implements EncryptedKVStore {
  private cache: Record<string, EncryptedEnvelope> | null = null;

  constructor(
    private readonly filePath: string,
    private readonly encryptionKey: Buffer
  ) {}

  private async load(): Promise<Record<string, EncryptedEnvelope>> {
    if (this.cache) return this.cache;
    try {
      const raw = await readFile(this.filePath, 'utf8');
      this.cache = JSON.parse(raw) as Record<string, EncryptedEnvelope>;
    } catch {
      this.cache = {};
    }
    return this.cache;
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(this.cache ?? {}, null, 2), 'utf8');
  }

  async get<T>(key: string): Promise<T | null> {
    const data = await this.load();
    const envelope = data[key];
    if (!envelope) return null;
    return decryptJson<T>(envelope, this.encryptionKey);
  }

  async set<T>(key: string, value: T): Promise<void> {
    const data = await this.load();
    data[key] = encryptJson(value, this.encryptionKey);
    await this.persist();
  }

  async delete(key: string): Promise<void> {
    const data = await this.load();
    delete data[key];
    await this.persist();
  }

  async keys(): Promise<string[]> {
    const data = await this.load();
    return Object.keys(data);
  }
}
