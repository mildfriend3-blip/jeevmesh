import { z } from 'zod';
import {
  DATA_PROVENANCES,
  INCIDENT_LIFECYCLE_STATES,
  INCIDENT_SEVERITIES,
  INCIDENT_SOURCES,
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
  location: geoLocationSchema.optional(),
  sensorSnapshotSummary: z.string().trim().max(500).optional(),
  lamportClock: z.number().int().min(0),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

export const updateIncidentStatusSchema = z.object({
  lifecycleState: z.enum(INCIDENT_LIFECYCLE_STATES),
  assignedResponderId: z.string().uuid().optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  note: z.string().trim().max(500).optional(),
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
  tenantId: z.string().trim().min(2).max(64).default('metro-sector-1'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});
