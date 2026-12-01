export type DeliveryState =
  | 'CREATED_LOCAL'
  | 'QUEUED'
  | 'SENDING'
  | 'SENT'
  | 'DELIVERED_CONFIRMED'
  | 'DELIVERY_UNKNOWN'
  | 'FAILED'
  | 'EXPIRED';

export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type FeaturePermission =
  | 'LOCATION'
  | 'BLUETOOTH'
  | 'MICROPHONE'
  | 'SMS_FALLBACK'
  | 'WEARABLE_PPG'
  | 'MOTION_SENSORS';

export interface MobileIncident {
  clientEventId: string;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  deliveryState: DeliveryState;
  createdAt: string;
  ackId?: string;
  latitude?: number;
  longitude?: number;
}

export interface MobileEmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  notifyViaSms: boolean;
}

export interface MobileEmergencyProfile {
  displayName: string;
  bloodGroup: string;
  allergies: string;
  medications: string;
  emergencyInstructions: string;
  shareMedicalOnSos: boolean;
}
