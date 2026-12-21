export type StudioSection =
  | "editor"
  | "voices"
  | "settings"
  | "batch"
  | "preview"
  | "history";

export type TtsModelId = "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts";

export type VoiceMode = "prebuilt" | "design" | "profiles";

export type DesignGender = "female" | "male";

export type DesignAgeGroup =
  | "child"
  | "teen"
  | "young_adult"
  | "adult"
  | "middle_aged"
  | "senior"
  | "elderly";

export type PerformancePresetId =
  | "kurumsal"
  | "reklam"
  | "egitici"
  | "belgesel"
  | "sinematik"
  | "hikaye"
  | "haber"
  | "sohbet"
  | "enerjik_sosyal"
  | "ozel";

export interface SampleAudioDto {
  data: string;
  mimeType: string;
}

export interface VoiceCatalogItem {
  id: string;
  displayName: string;
  description: string;
  gender: string;
  pitch: string;
  accent: string;
  context: string;
  persona: string;
  languageCode: string;
  type: "prebuilt" | "prompted" | "replicated" | string;
  expireTime?: string;
  sampleAudio: SampleAudioDto | null;
}

export interface AudioControlSettings {
  /** Exact local DSP time-stretch ratio (0.50 - 2.00) */
  speed: number;
  /** Exact local DSP pitch shift in semitones (-12 to +12) */
  pitchSemitones: number;
  /** AI-guided consistency preference (0 - 100%). Not a native API numeric parameter. */
  stability: number;
  /** AI-guided emotional expressiveness (0 - 100%). Mapped to concise style text. */
  emotionalIntensity: number;
  /** AI-guided emphasis intensity (0 - 100%). Mapped to concise style text. */
  emphasisIntensity: number;
}

export interface PronunciationEntry {
  id: string;
  term: string;
  pronunciation: string;
  enabled: boolean;
}

export interface VoiceProfile {
  id: string;
  name: string;
  voiceId: string;
  voiceDisplayName: string;
  voiceType: "prebuilt" | "prompted" | string;
  isDefaultPreset?: boolean;
  description?: string;
  genderLabel?: string;
  presetId: PerformancePresetId;
  performanceNote: string;
  controls: AudioControlSettings;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationResultMeta {
  id: string;
  text: string;
  excerpt: string;
  voiceId: string;
  voiceName: string;
  model: TtsModelId;
  presetId: PerformancePresetId;
  presetLabel: string;
  styleInstruction: string;
  durationSec: number;
  sampleRate: number;
  chunkCount: number;
  controls: AudioControlSettings;
  mode: "preview" | "full";
  createdAt: string;
}

export interface StoredHistoryItem extends GenerationResultMeta {
  wavBlob: Blob;
}
