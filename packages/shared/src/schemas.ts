import { z } from 'zod';
import {
  ALARM_VERIFICATION_STATES,
  DATA_PROVENANCES,
  INCIDENT_LIFECYCLE_STATES,
  INCIDENT_SEVERITIES,
  INCIDENT_SOURCES,
  LIVE_TRACK_KINDS,
  PERMISSION_TYPES,
  SENSOR_KINDS,
  USER_ROLES,
} from './types.js';

export const geoLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000),
  capturedAt: z.string().datetime(),
  consentGranted: z.boolean(),
});

export const createIncidentSchema = z.object({
  clientEventId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(3).max(2000),
  severity: z.enum(INCIDENT_SEVERITIES),
  source: z.enum(INCIDENT_SOURCES),
  provenance: z.enum(DATA_PROVENANCES).default('LIVE_VERIFIED'),
  stateCode: z.string().trim().min(2).max(8).optional(),
  districtCode: z.string().trim().min(2).max(40).optional(),
  connect112: z.boolean().default(true),
  location: geoLocationSchema.optional(),
  sensorSnapshotSummary: z.string().trim().max(500).optional(),
  lamportClock: z.number().int().min(0),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export const aadhaarOtpRequestSchema = z.object({
  idType: z.enum(['AADHAAR', 'ABHA']),
  identifier: z
    .string()
    .trim()
    .regex(/^(\d{12}|\d{14}|\d{2}-\d{4}-\d{4}-\d{4})$/, 'Enter valid 12-digit Aadhaar or 14-digit ABHA ID'),
  stateCode: z.string().trim().min(2).max(8).default('JH'),
  districtCode: z.string().trim().min(2).max(40).default('JH-RANCHI'),
  fullName: z.string().trim().min(2).max(120).optional(),
});

export const aadhaarOtpVerifySchema = z.object({
  challengeId: z.string().uuid(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export const doctorLoginSchema = z.object({
  licenseId: z.string().trim().min(5).max(40),
  password: z.string().min(1).max(128),
});

export const specializedPortalLoginSchema = z.object({
  role: z.enum([
    'HEALTH_WORKER',
    'AMBULANCE_OPERATOR',
    'HEALTH_CENTRE',
    'DISTRICT_HOSPITAL',
    'STATE_MINISTRY',
    'CENTRAL_MINISTRY',
  ]),
  credentialId: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});

export const updateIncidentStatusSchema = z.object({
  lifecycleState: z.enum(INCIDENT_LIFECYCLE_STATES),
  assignedResponderId: z.string().uuid().optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  alarmVerification: z.enum(ALARM_VERIFICATION_STATES).optional(),
  verificationNote: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
});

export const verifyAlarmSchema = z.object({
  alarmStatus: z.enum(['VERIFIED_TRUE', 'FALSE_ALARM']),
  verificationNote: z.string().trim().max(500).optional(),
});

export const dispatchSupportSchema = z.object({
  responderId: z.string().uuid().optional(),
  supportOriginLat: z.number().min(-90).max(90).optional(),
  supportOriginLon: z.number().min(-180).max(180).optional(),
  note: z.string().trim().max(500).optional(),
});

export const liveLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000).default(20),
  trackKind: z.enum(LIVE_TRACK_KINDS).default('SUPPORT_UNIT'),
  incidentId: z.string().uuid().optional(),
  unitCode: z.string().trim().max(40).optional(),
  capturedAt: z.string().datetime().optional(),
});

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  relationship: z.string().trim().min(1).max(60),
  phone: z.string().trim().regex(/^\+?[0-9\-\s]{7,20}$/, 'Invalid phone number format'),
  priority: z.number().int().min(1).max(10),
  notifyViaSms: z.boolean(),
});

export const emergencyProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  bloodGroup: z.string().trim().max(10).optional(),
  allergies: z.string().trim().max(500).optional(),
  medications: z.string().trim().max(500).optional(),
  medicalNotes: z.string().trim().max(1000).optional(),
  emergencyInstructions: z.string().trim().max(1000).optional(),
  shareMedicalOnSos: z.boolean(),
});

export const permissionUpdateSchema = z.object({
  permission: z.enum(PERMISSION_TYPES),
  granted: z.boolean(),
  reason: z.string().trim().max(300).optional(),
});

export const registerDeviceSchema = z.object({
  hardwareId: z.string().trim().min(4).max(64),
  name: z.string().trim().min(2).max(100),
  firmwareVersion: z.string().trim().min(1).max(32),
  sensors: z.array(z.enum(SENSOR_KINDS)).min(1),
  provenance: z.enum(DATA_PROVENANCES).default('LIVE_VERIFIED'),
});

export const registerUserSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[a-z]/, 'Password must include a lowercase letter')
    .regex(/[0-9]/, 'Password must include a digit'),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(USER_ROLES).default('CITIZEN'),
  tenantId: z.string().trim().min(2).max(64).default('india-health-grid'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});
