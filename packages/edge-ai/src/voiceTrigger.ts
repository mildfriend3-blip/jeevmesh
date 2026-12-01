export interface VoiceTriggerState {
  matchesInWindow: number;
  requiredMatches: number;
  triggered: boolean;
  lastMatchedPhrase?: string;
}

const DISTRESS_PHRASE_PATTERN =
  /(?:durga\s*ma+a?\s*b[ae]?ch[ao]+v?|durga\s*bach[ao]+v?|दुर्गा\s*मा[ँं]?\s*बचा[ओव])/gi;

/**
 * Women's safety voice distress detector.
 * Counts occurrences of "Durga Maa Bachav" (and phonetic/Devanagari variants)
 * inside a rolling time window (default 20s). Triggers immediate SOS on 3rd utterance.
 */
export class VoiceDistressDetector {
  private timestampsMs: number[] = [];

  constructor(
    private readonly requiredCount = 3,
    private readonly windowMs = 20_000
  ) {}

  processTranscript(transcript: string, nowMs: number = Date.now()): VoiceTriggerState {
    this.timestampsMs = this.timestampsMs.filter((ts) => nowMs - ts <= this.windowMs);

    const matches = transcript.match(DISTRESS_PHRASE_PATTERN);
    if (matches && matches.length > 0) {
      for (let i = 0; i < matches.length; i++) {
        this.timestampsMs.push(nowMs);
      }
    }

    const count = this.timestampsMs.length;
    const triggered = count >= this.requiredCount;
    return {
      matchesInWindow: count,
      requiredMatches: this.requiredCount,
      triggered,
      lastMatchedPhrase: matches?.at(-1),
    };
  }

  reset(): void {
    this.timestampsMs = [];
  }
}
