import { NativeModules, Platform } from 'react-native';

interface VaultModuleInterface {
  encryptAndSave(key: string, jsonPayload: string): Promise<boolean>;
  readAndDecrypt(key: string): Promise<string | null>;
  wipeAll(): Promise<boolean>;
}

interface BleModuleInterface {
  startScan(serviceUuid: string): Promise<boolean>;
  stopScan(): Promise<boolean>;
  sendEncryptedPacket(deviceAddress: string, packetJson: string): Promise<boolean>;
}

interface SmsModuleInterface {
  sendEmergencySms(phoneNumber: string, compactPayload: string): Promise<{ status: 'SENT' | 'FAILED'; detail: string }>;
}

const { JeevMeshVaultModule, JeevMeshBleModule, JeevMeshSmsModule } = NativeModules;

export const NativeVault: VaultModuleInterface =
  Platform.OS === 'android' && JeevMeshVaultModule
    ? JeevMeshVaultModule
    : {
        async encryptAndSave() {
          return false;
        },
        async readAndDecrypt() {
          return null;
        },
        async wipeAll() {
          return false;
        },
      };

export const NativeBle: BleModuleInterface =
  Platform.OS === 'android' && JeevMeshBleModule
    ? JeevMeshBleModule
    : {
        async startScan() {
          throw new Error('Android BLE native module unavailable on this host');
        },
        async stopScan() {
          return true;
        },
        async sendEncryptedPacket() {
          throw new Error('Android BLE native module unavailable on this host');
        },
      };

export const NativeSms: SmsModuleInterface =
  Platform.OS === 'android' && JeevMeshSmsModule
    ? JeevMeshSmsModule
    : {
        async sendEmergencySms() {
          return { status: 'FAILED', detail: 'Android SmsManager unavailable outside Android device' };
        },
      };
