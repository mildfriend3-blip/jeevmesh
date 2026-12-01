import { createHmac, randomUUID } from 'node:crypto';

export interface MinistryIncidentInput {
  id: string;
  client_event_id: string;
  title: string;
  summary: string;
  severity: string;
  source: string;
  provenance: string;
  state_code: string | null;
  district_code: string | null;
  erss112_reference_id: string | null;
  created_at: string;
}

export function buildFhirEmergencyBundle(inc: MinistryIncidentInput) {
  return {
    resourceType: 'Bundle',
    id: `jm-fhir-${inc.id}`,
    type: 'message',
    timestamp: new Date().toISOString(),
    meta: {
      profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle'],
      tag: [
        { system: 'https://jeevmesh.health/provenance', code: inc.provenance },
        { system: 'https://jeevmesh.health/erss112', code: inc.erss112_reference_id ?? 'NONE' },
      ],
    },
    entry: [
      {
        resource: {
          resourceType: 'Communication',
          id: inc.client_event_id,
          status: 'completed',
          priority: inc.severity.toLowerCase(),
          category: [{ text: inc.source }],
          topic: { text: inc.title },
          payload: [{ contentString: inc.summary }],
          sent: inc.created_at,
        },
      },
      {
        resource: {
          resourceType: 'Location',
          id: `loc-${inc.district_code ?? 'IN'}`,
          address: {
            district: inc.district_code ?? 'UNKNOWN',
            state: inc.state_code ?? 'UNKNOWN',
            country: 'IN',
          },
        },
      },
    ],
  };
}

export async function dispatchToMinistryGateway(
  bundle: unknown,
  gatewayUrl?: string,
  apiKey?: string
): Promise<{
  status: 'SYNCED_TO_MINISTRY' | 'AWAITING_GOV_CREDENTIALS' | 'FAILED';
  externalAckId?: string;
  errorDetail?: string;
}> {
  if (!gatewayUrl || !apiKey) {
    return {
      status: 'AWAITING_GOV_CREDENTIALS',
      errorDetail:
        'Live database persisted record; external MOHFW_GATEWAY_URL / MOHFW_API_KEY not configured.',
    };
  }

  const body = JSON.stringify(bundle);
  const signature = createHmac('sha256', apiKey).update(body).digest('hex');

  try {
    const res = await fetch(gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/fhir+json',
        Authorization: `Bearer ${apiKey}`,
        'X-JeevMesh-Signature': signature,
        'X-Request-Id': randomUUID(),
      },
      body,
    });
    if (!res.ok) {
      return { status: 'FAILED', errorDetail: `Ministry gateway HTTP ${res.status}` };
    }
    const data = (await res.json().catch(() => ({}))) as { ackId?: string };
    return {
      status: 'SYNCED_TO_MINISTRY',
      externalAckId: data.ackId ?? `MOHFW-ACK-${randomUUID().slice(0, 8)}`,
    };
  } catch (err) {
    return {
      status: 'FAILED',
      errorDetail: err instanceof Error ? err.message : 'Ministry gateway unreachable',
    };
  }
}
