export const DELIVERY_STATES = [
  'CREATED_LOCAL',
  'QUEUED',
  'SENDING',
  'SENT',
  'DELIVERED_CONFIRMED',
  'DELIVERY_UNKNOWN',
  'FAILED',
  'EXPIRED',
] as const;

export type DeliveryState = (typeof DELIVERY_STATES)[number];

export const INCIDENT_LIFECYCLE_STATES = [
  'OPEN',
  'ACKNOWLEDGED',
  'DISPATCHED',
  'ON_SCENE',
  'RESOLVED',
  'CANCELLED',
] as const;

export type IncidentLifecycleState = (typeof INCIDENT_LIFECYCLE_STATES)[number];

export const ALARM_VERIFICATION_STATES = [
  'UNVERIFIED',
  'VERIFIED_TRUE',
  'FALSE_ALARM',
] as const;

export type AlarmVerificationState = (typeof ALARM_VERIFICATION_STATES)[number];

export const LIVE_TRACK_KINDS = [
  'ALERT_ORIGIN',
  'SUPPORT_UNIT',
  'CITIZEN_LIVE',
] as const;

export type LiveTrackKind = (typeof LIVE_TRACK_KINDS)[number];

export const INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];

export const INCIDENT_SOURCES = [
  'MANUAL_SOS',
  'EDGE_AI_ASSISTED',
  'MESH_RELAY',
  'COMMAND_DISPATCH',
] as const;
export type IncidentSource = (typeof INCIDENT_SOURCES)[number];

export const DATA_PROVENANCES = ['LIVE_VERIFIED', 'LOCAL_DEVICE', 'SIMULATED_DEMO'] as const;
export type DataProvenance = (typeof DATA_PROVENANCES)[number];

export const USER_ROLES = [
  'CITIZEN',
  'HEALTH_WORKER',
  'DOCTOR',
  'AMBULANCE_OPERATOR',
  'HEALTH_CENTRE',
  'DISTRICT_HOSPITAL',
  'STATE_MINISTRY',
  'CENTRAL_MINISTRY',
  'RESPONDER',
  'COMMANDER',
  'GOVERNANCE_ADMIN',
  'HEALTH_ANALYST',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const JURISDICTION_LEVELS = ['SELF', 'DISTRICT', 'STATE', 'NATIONAL'] as const;
export type JurisdictionLevel = (typeof JURISDICTION_LEVELS)[number];

export const ERSS_112_STATUSES = [
  'NONE',
  'QUEUED_FOR_112',
  'DISPATCHED_112_SANDBOX',
  'DISPATCHED_112_LIVE',
  'DIAL_112_FALLBACK',
] as const;
export type Erss112Status = (typeof ERSS_112_STATUSES)[number];

export const SENSOR_KINDS = ['INMP441', 'MAX30102', 'MPU6050', 'GPS', 'ESP32_S3'] as const;
export type SensorKind = (typeof SENSOR_KINDS)[number];

export const PERMISSION_TYPES = [
  'LOCATION',
  'MICROPHONE',
  'BLUETOOTH',
  'SMS_FALLBACK',
  'WEARABLE_PPG',
  'MOTION_SENSORS',
] as const;
export type PermissionType = (typeof PERMISSION_TYPES)[number];

export const TRANSPORT_CHANNELS = [
  'HTTPS_API',
  'BLE_MESH',
  'CELLULAR_SMS',
  'LOCAL_ONLY',
] as const;
export type TransportChannel = (typeof TRANSPORT_CHANNELS)[number];

export interface GeoLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
  consentGranted: boolean;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
  notifyViaSms: boolean;
}

export interface OfflineEmergencyProfile {
  userId: string;
  displayName: string;
  bloodGroup?: string;
  allergies?: string;
  medications?: string;
  medicalNotes?: string;
  emergencyInstructions?: string;
  shareMedicalOnSos: boolean;
  updatedAt: string;
}

export interface DeliveryReceipt {
  ackId: string;
  acknowledgedBy: string;
  channel: TransportChannel;
  confirmedAt: string;
  serverIncidentId?: string;
  signature?: string;
}

export interface IncidentRecord {
  clientEventId: string;
  serverIncidentId?: string;
  tenantId: string;
  citizenId: string;
  stateCode?: string;
  districtCode?: string;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  source: IncidentSource;
  provenance: DataProvenance;
  lifecycleState: IncidentLifecycleState;
  deliveryState: DeliveryState;
  deliveryReceipt?: DeliveryReceipt;
  erss112Status?: Erss112Status;
  erss112ReferenceId?: string;
  location?: GeoLocation;
  sensorSnapshotSummary?: string;
  /** Consumer sensor cues are advisory only and never medical diagnoses */
  advisoryNotice?: string;
  lamportClock: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  assignedResponderId?: string;
}
