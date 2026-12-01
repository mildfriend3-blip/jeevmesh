import { PermissionsAndroid, Platform } from 'react-native';
import type { FeaturePermission } from '../types';

/**
 * Requests Android OS runtime permissions ONLY when the user explicitly enables
 * the corresponding safety feature. Never secretly activates microphone, GPS, or BLE.
 */
export async function requestFeaturePermission(
  feature: FeaturePermission
): Promise<{ granted: boolean; message: string }> {
  if (Platform.OS !== 'android') {
    return { granted: false, message: 'Android runtime permissions apply to Android devices only.' };
  }

  if (feature === 'LOCATION') {
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'JeevMesh SOS Location Access',
        message: 'Used strictly when you trigger an SOS with location sharing enabled.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      }
    );
    return {
      granted: res === PermissionsAndroid.RESULTS.GRANTED,
      message: res === PermissionsAndroid.RESULTS.GRANTED ? 'Location permission granted' : 'Location denied',
    };
  }

  if (feature === 'MICROPHONE') {
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: 'JeevMesh Local Acoustic Feature Access',
        message: 'Processes short-lived local volume/distress features only. No audio is uploaded.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      }
    );
    return {
      granted: res === PermissionsAndroid.RESULTS.GRANTED,
      message: res === PermissionsAndroid.RESULTS.GRANTED ? 'Microphone permission granted' : 'Microphone denied',
    };
  }

  if (feature === 'SMS_FALLBACK') {
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.SEND_SMS,
      {
        title: 'JeevMesh Cellular SMS Fallback',
        message: 'Sends a compact 160-character SOS text only when data connectivity fails.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      }
    );
    return {
      granted: res === PermissionsAndroid.RESULTS.GRANTED,
      message: res === PermissionsAndroid.RESULTS.GRANTED ? 'SMS permission granted' : 'SMS denied',
    };
  }

  if (feature === 'BLUETOOTH') {
    if (Number(Platform.Version) >= 31) {
      const res = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
      ]);
      const ok =
        res[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] === PermissionsAndroid.RESULTS.GRANTED &&
        res[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED;
      return {
        granted: ok,
        message: ok ? 'Bluetooth permissions granted' : 'Bluetooth permissions denied',
      };
    }
    return { granted: true, message: 'Legacy Android BLE permission active' };
  }

  // WEARABLE_PPG and MOTION_SENSORS come from paired ESP32-S3 or device IMU
  return { granted: true, message: `${feature} enabled in app settings` };
}
