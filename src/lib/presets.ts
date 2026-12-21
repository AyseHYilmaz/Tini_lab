import type {
  AudioControlSettings,
  DesignAgeGroup,
  PerformancePresetId,
  TtsModelId,
  VoiceProfile,
} from "../types/studio";

export const DEFAULT_AUDIO_CONTROLS: AudioControlSettings = {
  speed: 1.0,
  pitchSemitones: 0,
  stability: 80,
  emotionalIntensity: 40,
  emphasisIntensity: 50,
};

export interface ModelOption {
  id: TtsModelId;
  label: string;
  description: string;
  badge: string;
}

export const TTS_MODELS: ModelOption[] = [
  {
    id: "gemini-3.8-flash-tts",
    label: "gemini-3.8-flash-tts",
    description:
      "Varsayılan stüdyo modeli. Özel ses tasarımı ve yüksek ifade doğruluğu sunar.",
    badge: "Varsayılan",
  },
  {
    id: "gemini-3.8-flash-lite-tts",
    label: "gemini-3.8-flash-lite-tts",
    description:
      "Düşük gecikmeli hızlı alternatif. Uzun metin okumaları ve hızlı önizlemeler için uygundur.",
    badge: "Hızlı",
  },
];

export interface PerformancePreset {
  id: PerformancePresetId;
  label: string;
  shortDesc: string;
  stylePrompt: string;
}

export const PERFORMANCE_PRESETS: PerformancePreset[] = [
  {
    id: "kurumsal",
    label: "Kurumsal anlatım",
    shortDesc: "Net, güven veren, ölçülü diksiyon",
    stylePrompt:
      "Professional corporate narration, clear diction, balanced confident tone, steady pacing",
  },
  {
    id: "reklam",
    label: "Reklam seslendirmesi",
    shortDesc: "Canlı, ikna edici, yüksek enerji",
    stylePrompt:
      "Polished commercial voiceover, engaging persuasive delivery, bright articulation",
  },
  {
    id: "egitici",
    label: "Eğitici anlatım",
    shortDesc: "Öğretici, sabırlı, anlaşılır tempo",
    stylePrompt:
      "Clear educational narration, patient informative pacing, well-structured pauses for comprehension",
  },
  {
    id: "belgesel",
    label: "Belgesel",
    shortDesc: "Sakin, merak uyandıran, derinlikli",
    stylePrompt:
      "Composed documentary narration, thoughtful calm cadence, measured reflective delivery",
  },
  {
    id: "sinematik",
    label: "Sinematik anlatım",
    shortDesc: "Etkileyici, dramatik duraklamalı",
    stylePrompt:
      "Cinematic dramatic narration, grand atmospheric presence, deliberate pauses",
  },
  {
    id: "hikaye",
    label: "Hikâye anlatımı",
    shortDesc: "Akıcı, imgesel, sürükleyici ton",
    stylePrompt:
      "Captivating storytelling narration, fluid natural rhythm, vivid narrative flow",
  },
  {
    id: "haber",
    label: "Haber spikeri",
    shortDesc: "Tarafsız, tempolu, kusursuz telaffuz",
    stylePrompt:
      "Crisp broadcast news anchor delivery, objective articulate phrasing, brisk steady tempo",
  },
  {
    id: "sohbet",
    label: "Günlük sohbet",
    shortDesc: "Rahat, içten, konuşma dili ritmi",
    stylePrompt:
      "Relaxed conversational delivery, approachable natural cadence, unforced phrasing",
  },
  {
    id: "enerjik_sosyal",
    label: "Enerjik sosyal medya anlatımı",
    shortDesc: "Dinamik, hızlı, dikkat çekici",
    stylePrompt:
      "Energetic social media voiceover, lively dynamic cadence, punchy expressive phrasing",
  },
  {
    id: "ozel",
    label: "Özel anlatım",
    shortDesc: "Yalnızca yazdığınız talimat kullanılır",
    stylePrompt: "",
  },
];

export interface AgeGroupOption {
  id: DesignAgeGroup;
  label: string;
  enabled: boolean;
  reason?: string;
}

export const DESIGN_AGE_GROUPS: AgeGroupOption[] = [
  {
    id: "child",
    label: "Çocuk (6–12)",
    enabled: false,
    reason:
      "Model ve güvenlik politikaları gereği 18 yaş altı ses tasarımı desteklenmemektedir.",
  },
  {
    id: "teen",
    label: "Ergen (13–17)",
    enabled: false,
    reason:
      "Model ve güvenlik politikaları gereği 18 yaş altı ses tasarımı desteklenmemektedir.",
  },
  {
    id: "young_adult",
    label: "Genç yetişkin (18–29)",
    enabled: true,
  },
  {
    id: "adult",
    label: "Yetişkin (30–44)",
    enabled: true,
  },
  {
    id: "middle_aged",
    label: "Orta yaşlı (45–59)",
    enabled: true,
  },
  {
    id: "senior",
    label: "İleri yaşlı (60–74)",
    enabled: true,
  },
  {
    id: "elderly",
    label: "İleri yaşlı (75+)",
    enabled: true,
  },
];

export const VOICE_TRAITS: string[] = [
  "Doğal",
  "Tok",
  "Kalın",
  "İnce",
  "Yumuşak",
  "Sıcak",
  "Parlak",
  "Derin",
  "Otoriter",
  "Samimi",
];

export const ACCENT_OPTIONS: string[] = ["Standart Türkiye Türkçesi"];

export const DEFAULT_TURKISH_SAMPLE_TEXT =
  "Merhaba! Tını Lab ile metinlerinizi stüdyo kalitesinde, doğal ve akıcı Türkçe seslendirmelere dönüştürebilirsiniz. Şeffaf iletişim, doğru vurgu ve kusursuz telaffuz her projenin temelidir.";

export const DEFAULT_PREVIEW_SENTENCE =
  "Merhaba, ben seçili Türkçe seslendirme profiliniz. Doğal, temiz ve anlaşılır diksiyon ile metninizi seslendirmeye hazırım.";

/**
 * Translates selected performance preset, AI-guided sliders, and custom note
 * into a concise speech_metadata.style instruction.
 * NOTE: Permanent voice traits (age, gender, timbre, accent) are intentionally
 * excluded here so they remain governed exclusively by the voice ID / design.
 */
export function buildStyleInstruction(
  presetId: PerformancePresetId,
  controls: AudioControlSettings,
  customInstruction: string
): string {
  const parts: string[] = [];
  const preset = PERFORMANCE_PRESETS.find((p) => p.id === presetId);

  if (preset && preset.stylePrompt) {
    parts.push(preset.stylePrompt);
  }

  // Stability -> controlled consistency descriptor (never a fake numeric API param)
  if (controls.stability >= 85) {
    parts.push("highly consistent, steady controlled delivery");
  } else if (controls.stability >= 65) {
    parts.push("consistent measured delivery");
  } else if (controls.stability >= 35) {
    parts.push("naturally varied expressive delivery");
  } else {
    parts.push("highly dynamic varied delivery");
  }

  // Emotional intensity
  if (controls.emotionalIntensity <= 15) {
    parts.push("restrained neutral emotion");
  } else if (controls.emotionalIntensity <= 35) {
    parts.push("subtle understated emotion");
  } else if (controls.emotionalIntensity <= 60) {
    parts.push("moderate balanced emotion");
  } else if (controls.emotionalIntensity <= 80) {
    parts.push("pronounced emotional expression");
  } else {
    parts.push("intense vivid emotion");
  }

  // Emphasis intensity
  if (controls.emphasisIntensity <= 15) {
    parts.push("even unemphasized phrasing");
  } else if (controls.emphasisIntensity <= 35) {
    parts.push("light subtle emphasis");
  } else if (controls.emphasisIntensity <= 60) {
    parts.push("clear natural emphasis on key words");
  } else if (controls.emphasisIntensity <= 80) {
    parts.push("strong deliberate emphasis");
  } else {
    parts.push("bold pronounced emphasis on focal words");
  }

  const trimmedNote = customInstruction.trim();
  if (trimmedNote) {
    parts.push(trimmedNote);
  }

  parts.push(
    "Clean isolated studio speech in Standard Turkish. No background music, no sound effects, no ambient noise, single speaker only"
  );

  return parts.join(". ");
}

export function createStarterProfiles(): VoiceProfile[] {
  const now = new Date().toISOString();
  return [
    {
      id: "preset-derin-net-profesyonel",
      name: "Derin & Net Profesyonel",
      voiceId: "voice_lrrrjpctrw59",
      voiceDisplayName: "Derin & Net Profesyonel",
      voiceType: "prompted",
      isDefaultPreset: true,
      description:
        "Referans sese benzer derin, net, profesyonel ve dengeli teknik anlatım profili.",
      genderLabel: "Erkek",
      presetId: "kurumsal",
      performanceNote:
        "Measured technical explainer cadence with calm pauses after key terms.",
      controls: {
        speed: 0.95,
        pitchSemitones: 0,
        stability: 60,
        emotionalIntensity: 45,
        emphasisIntensity: 60,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-kurumsal-erkek",
      name: "Kurumsal Erkek",
      voiceId: "charon",
      voiceDisplayName: "Charon",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Güven veren, dengeli ve profesyonel kurumsal sunum tonu.",
      genderLabel: "Erkek",
      presetId: "kurumsal",
      performanceNote: "",
      controls: {
        speed: 1.0,
        pitchSemitones: 0,
        stability: 85,
        emotionalIntensity: 30,
        emphasisIntensity: 55,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-kurumsal-kadin",
      name: "Kurumsal Kadın",
      voiceId: "aoede",
      voiceDisplayName: "Aoede",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Net artikülasyonlu, kurumsal tanıtım ve IVR uyumlu ses.",
      genderLabel: "Kadın",
      presetId: "kurumsal",
      performanceNote: "",
      controls: {
        speed: 1.0,
        pitchSemitones: 0,
        stability: 85,
        emotionalIntensity: 35,
        emphasisIntensity: 50,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-enerjik-erkek",
      name: "Enerjik Erkek",
      voiceId: "puck",
      voiceDisplayName: "Puck",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Reklam ve sosyal medya içerikleri için dinamik anlatım.",
      genderLabel: "Erkek",
      presetId: "enerjik_sosyal",
      performanceNote: "",
      controls: {
        speed: 1.05,
        pitchSemitones: 0,
        stability: 70,
        emotionalIntensity: 70,
        emphasisIntensity: 75,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-enerjik-kadin",
      name: "Enerjik Kadın",
      voiceId: "zephyr",
      voiceDisplayName: "Zephyr",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Canlı, modern ve ikna edici kampanya seslendirmesi.",
      genderLabel: "Kadın",
      presetId: "reklam",
      performanceNote: "",
      controls: {
        speed: 1.05,
        pitchSemitones: 0,
        stability: 72,
        emotionalIntensity: 68,
        emphasisIntensity: 72,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-egitici",
      name: "Eğitici Anlatıcı",
      voiceId: "tr-tr-tutor-1",
      voiceDisplayName: "Tutor 1 (tr-TR)",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Doğal Türkçe e-öğrenme ve ders anlatımları için sabırlı tempo.",
      genderLabel: "Kadın",
      presetId: "egitici",
      performanceNote: "",
      controls: {
        speed: 0.95,
        pitchSemitones: 0,
        stability: 88,
        emotionalIntensity: 35,
        emphasisIntensity: 60,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-belgesel",
      name: "Belgesel Anlatıcısı",
      voiceId: "tr-tr-storyteller-1",
      voiceDisplayName: "Storyteller 1 (tr-TR)",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Doğal Türkçe belgesel ve hikâye anlatımı için tok, ölçülü ses.",
      genderLabel: "Erkek",
      presetId: "belgesel",
      performanceNote: "",
      controls: {
        speed: 0.95,
        pitchSemitones: 0,
        stability: 86,
        emotionalIntensity: 45,
        emphasisIntensity: 55,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "preset-sinematik",
      name: "Sinematik Anlatıcı",
      voiceId: "fenrir",
      voiceDisplayName: "Fenrir",
      voiceType: "prebuilt",
      isDefaultPreset: true,
      description: "Fragman ve tanıtımlar için dramatik ve etkileyici anlatım.",
      genderLabel: "Erkek",
      presetId: "sinematik",
      performanceNote: "",
      controls: {
        speed: 0.92,
        pitchSemitones: -1.5,
        stability: 78,
        emotionalIntensity: 65,
        emphasisIntensity: 78,
      },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function translateGenderLabel(gender: string): string {
  const g = gender.toLowerCase();
  if (g === "female") return "Kadın";
  if (g === "male") return "Erkek";
  if (g === "neutral") return "Nötr";
  return gender || "Belirtilmedi";
}

export function translatePitchLabel(pitch: string): string {
  const p = pitch.toLowerCase();
  if (p === "low") return "Pes (Kalın)";
  if (p === "medium") return "Orta";
  if (p === "high") return "Tiz (İnce)";
  return pitch || "Standart";
}

export function estimateTurkishDurationSec(text: string, speed: number): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (words === 0) return 0;
  // Average natural Turkish narration pace is ~128 words/min (~2.13 words/sec)
  const baseSec = words / 2.13;
  const safeSpeed = Math.max(0.5, Math.min(2.0, speed || 1));
  return baseSec / safeSpeed;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatDurationPrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
