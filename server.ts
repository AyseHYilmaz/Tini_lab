import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const ALLOWED_TTS_MODELS = new Set([
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
]);

const DEFAULT_TTS_MODEL = "gemini-3.8-flash-tts";

// Adult-only age groups permitted for Voice Design (18+)
const ALLOWED_AGE_GROUPS: Record<string, string> = {
  young_adult: "young adult (18–29 years old)",
  adult: "adult (30–44 years old)",
  middle_aged: "middle-aged adult (45–59 years old)",
  senior: "older adult (60–74 years old)",
  elderly: "elderly adult (75+ years old)",
};

const BLOCKED_AGE_GROUPS = new Set(["child", "teen"]);

const ALLOWED_GENDERS: Record<string, string> = {
  female: "female",
  male: "male",
};

const TRAIT_MAP_EN: Record<string, string> = {
  "Doğal": "natural",
  "Tok": "resonant and full-bodied",
  "Kalın": "low-pitched and thick",
  "İnce": "light and slender",
  "Yumuşak": "soft and gentle",
  "Sıcak": "warm",
  "Parlak": "bright and crisp",
  "Derin": "deep",
  "Otoriter": "authoritative and confident",
  "Samimi": "friendly and approachable",
};

const PREVIEW_SAMPLE_TEXT =
  "Merhaba, ben Tını Lab ses önizlemeniz. Doğal, temiz ve akıcı Türkçe telaffuz ile projeniz için profesyonel seslendirme üretmeye hazırım.";

// Dedicated v1beta client for Gemini TTS & Voices API.
// Module-scope singleton; never exposes GEMINI_API_KEY to clients.
let cachedAudioAi: GoogleGenAI | null = null;
let cachedApiKey = "";

function getAudioAi(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!cachedAudioAi || cachedApiKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAudioAi;
}

interface TranslatedError {
  status: number;
  code: string;
  message: string;
}

function mapGeminiErrorToTurkish(err: unknown): TranslatedError {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();
  const statusHint =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  if (lower.includes("api_key_invalid") || lower.includes("api key not valid")) {
    return {
      status: 400,
      code: "API_KEY_INVALID",
      message:
        "API anahtarı geçersiz görünüyor. Lütfen Ayarlar > Gizli Bilgiler (Secrets) panelinden geçerli bir Gemini API anahtarı yapılandırın.",
    };
  }

  if (
    statusHint === 403 ||
    lower.includes("permission_denied") ||
    lower.includes("forbidden")
  ) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "Bu işlem veya seçilen ses modeli için API erişim izni bulunmuyor. Lütfen Ayarlar > Gizli Bilgiler (Secrets) panelindeki API anahtarını kontrol edin.",
    };
  }

  if (
    statusHint === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "İstek hızı sınırına veya kullanım kotasına ulaşıldı. Lütfen kısa bir süre bekleyip yeniden deneyin veya faturalandırması etkin bir API anahtarı kullanın.",
    };
  }

  if (statusHint === 404 || lower.includes("not_found")) {
    if (lower.includes("voice")) {
      return {
        status: 404,
        code: "VOICE_NOT_FOUND",
        message:
          "Seçilen ses kimliği artık kullanılamıyor veya bulunamadı. Lütfen Hazır Sesler listesinden başka bir ses seçin ya da yeni bir özel ses tasarlayın.",
      };
    }
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message:
        "İstenen konuşma modeli veya API uç noktası bu anahtar için bulunamadı. Daha hızlı alternatif olan gemini-3.8-flash-lite-tts modelini deneyebilirsiniz.",
    };
  }

  if (
    lower.includes("safety") ||
    lower.includes("policy") ||
    lower.includes("blocked") ||
    lower.includes("prohibited")
  ) {
    return {
      status: 400,
      code: "POLICY_BLOCKED",
      message:
        "İstek, güvenlik ve ses kullanım politikaları nedeniyle engellendi. Lütfen metin veya ses tanımını gözden geçirerek tekrar deneyin.",
    };
  }

  if (
    lower.includes("timeout") ||
    lower.includes("deadline") ||
    lower.includes("aborted") ||
    lower.includes("econnreset")
  ) {
    return {
      status: 504,
      code: "TIMEOUT",
      message:
        "Ses üretim sunucusundan zamanında yanıt alınamadı. Daha kısa bir metin parçasıyla veya hızlı model ile yeniden deneyin.",
    };
  }

  if (statusHint === 400 || lower.includes("invalid_argument")) {
    return {
      status: 400,
      code: "INVALID_ARGUMENT",
      message:
        "Gönderilen seslendirme parametreleri API tarafından kabul edilmedi. Seçilen ses kimliğini, model ayarını ve açıklama alanlarını kontrol edin.",
    };
  }

  return {
    status: statusHint >= 400 && statusHint < 600 ? statusHint : 500,
    code: "UPSTREAM_ERROR",
    message:
      "Ses servisiyle iletişim kurulurken beklenmeyen bir hata oluştu. Lütfen biraz sonra tekrar deneyin.",
  };
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    const status =
      typeof err === "object" && err !== null && "status" in err
        ? Number((err as { status?: unknown }).status)
        : 0;
    const retryable =
      status === 503 ||
      status === 502 ||
      status === 504 ||
      msg.includes("temporarily unavailable");
    if (!retryable) throw err;
    await new Promise((r) => setTimeout(r, 900));
    return await fn();
  }
}

function isValidVoiceId(id: string): boolean {
  if (!id || id.length > 128) return false;
  return /^[a-zA-Z0-9_-]+$/.test(id);
}

function normalizeAudioPayload(audioObj: unknown): {
  data: string;
  mimeType: string;
} | null {
  if (!audioObj || typeof audioObj !== "object") return null;
  const obj = audioObj as Record<string, unknown>;
  const data = typeof obj.data === "string" ? obj.data.trim() : "";
  if (!data) return null;
  const mime =
    typeof obj.mime_type === "string"
      ? obj.mime_type
      : typeof obj.mimeType === "string"
        ? obj.mimeType
        : "audio/wav";
  return { data, mimeType: mime };
}

function extractVoiceDto(raw: Record<string, unknown>) {
  const sampleRaw = raw.sample_audio ?? raw.sampleAudio;
  const sample = normalizeAudioPayload(sampleRaw);
  const id =
    typeof raw.id === "string"
      ? raw.id
      : typeof raw.display_name === "string"
        ? raw.display_name
        : "";
  return {
    id,
    displayName:
      typeof raw.display_name === "string"
        ? raw.display_name
        : typeof raw.displayName === "string"
          ? raw.displayName
          : id,
    description: typeof raw.description === "string" ? raw.description : "",
    gender: typeof raw.gender === "string" ? raw.gender : "",
    pitch: typeof raw.pitch === "string" ? raw.pitch : "",
    accent: typeof raw.accent === "string" ? raw.accent : "",
    context: typeof raw.context === "string" ? raw.context : "",
    persona: typeof raw.persona === "string" ? raw.persona : "",
    languageCode:
      typeof raw.language_code === "string"
        ? raw.language_code
        : typeof raw.languageCode === "string"
          ? raw.languageCode
          : "",
    type: typeof raw.type === "string" ? raw.type : "prebuilt",
    expireTime:
      typeof raw.expire_time === "string"
        ? raw.expire_time
        : typeof raw.expireTime === "string"
          ? raw.expireTime
          : undefined,
    sampleAudio: sample,
  };
}

function buildVoiceDesignPrompt(params: {
  gender: string;
  ageGroup: string;
  traits: string[];
  description: string;
}): string {
  const genderEn = ALLOWED_GENDERS[params.gender] || "neutral";
  const ageEn = ALLOWED_AGE_GROUPS[params.ageGroup] || "adult (30–44 years old)";
  const traitEnList = params.traits
    .map((t) => TRAIT_MAP_EN[t])
    .filter((v): v is string => Boolean(v));

  const parts: string[] = [
    `A fictional synthetic ${ageEn} ${genderEn} Turkish voice speaking Standard Turkey Turkish (İstanbul Türkçesi, tr-TR).`,
  ];

  if (traitEnList.length > 0) {
    parts.push(`Permanent vocal timbre and character: ${traitEnList.join(", ")}.`);
  }

  const trimmedDesc = params.description.trim().slice(0, 600);
  if (trimmedDesc) {
    parts.push(`Additional vocal characteristics: ${trimmedDesc}.`);
  }

  parts.push(
    "Clean, isolated studio-quality voice with crisp Turkish articulation, clear vowels and consonants, no background music, no sound effects, no ambient noise, single speaker only."
  );

  return parts.join(" ");
}

function sanitizeStyleInstruction(rawStyle: string): string {
  const clean = rawStyle.replace(/\s+/g, " ").trim().slice(0, 420);
  const isolation =
    "Clean isolated studio speech in Standard Turkish only. No background music, no sound effects, no ambient noise, single speaker only.";
  if (!clean) return isolation;
  if (clean.toLowerCase().includes("no background music")) return clean;
  return `${clean}. ${isolation}`;
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

// Health check (never exposes secrets)
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    configured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
    models: Array.from(ALLOWED_TTS_MODELS),
    defaultModel: DEFAULT_TTS_MODEL,
  });
});

// List voices from Gemini Voices API (v1beta)
// Orders: user custom (prompted) -> native tr-TR -> multilingual prebuilt studio voices
app.get("/api/voices", async (req: Request, res: Response) => {
  const client = getAudioAi();
  if (!client) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      message:
        "Sunucuda Gemini API anahtarı yapılandırılmamış. Lütfen Ayarlar > Gizli Bilgiler (Secrets) panelinden GEMINI_API_KEY ekleyin.",
    });
    return;
  }

  try {
    const typeParam =
      typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
    const genderParam =
      typeof req.query.gender === "string" ? req.query.gender.trim().toLowerCase() : "";
    const pitchParam =
      typeof req.query.pitch === "string" ? req.query.pitch.trim().toLowerCase() : "";
    const searchParam =
      typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : "";

    const sharedFilters: Record<string, unknown> = {};
    if (genderParam && ["female", "male", "neutral"].includes(genderParam)) {
      sharedFilters.gender = [genderParam];
    }
    if (pitchParam && ["low", "medium", "high"].includes(pitchParam)) {
      sharedFilters.pitch = [pitchParam];
    }
    if (searchParam) {
      sharedFilters.search = searchParam;
    }

    const callList = (extra: Record<string, unknown>) =>
      client.voices.list({
        ...sharedFilters,
        ...extra,
      } as Parameters<typeof client.voices.list>[0]);

    const featuredNames = [
      "charon",
      "aoede",
      "puck",
      "zephyr",
      "orus",
      "fenrir",
    ];

    let combinedRaw: Array<Record<string, unknown>> = [];

    if (typeParam && ["prebuilt", "prompted", "replicated"].includes(typeParam)) {
      const resp = await withTransientRetry(() =>
        callList({ type: [typeParam], page_size: 100 })
      );
      combinedRaw = (resp.voices || []) as unknown as Array<
        Record<string, unknown>
      >;
    } else if (searchParam) {
      const resp = await withTransientRetry(() => callList({ page_size: 100 }));
      combinedRaw = (resp.voices || []) as unknown as Array<
        Record<string, unknown>
      >;
    } else {
      const [promptedRes, turkishRes, prebuiltRes, ...featuredRes] =
        await Promise.allSettled([
          callList({ type: ["prompted"], page_size: 50 }),
          callList({ language_code: ["tr-TR"], page_size: 50 }),
          callList({ language_code: ["en-US"], page_size: 40 }),
          ...featuredNames.map((n) => callList({ search: n, page_size: 5 })),
        ]);

      const pushFrom = (result: PromiseSettledResult<Awaited<ReturnType<typeof callList>>>) => {
        if (result.status === "fulfilled" && Array.isArray(result.value.voices)) {
          combinedRaw.push(
            ...(result.value.voices as unknown as Array<Record<string, unknown>>)
          );
        }
      };

      pushFrom(promptedRes);
      pushFrom(turkishRes);
      for (const f of featuredRes) {
        if (f.status === "fulfilled" && Array.isArray(f.value.voices)) {
          const exactMatches = f.value.voices.filter((v) =>
            featuredNames.includes((v.id || "").toLowerCase())
          );
          combinedRaw.push(
            ...(exactMatches as unknown as Array<Record<string, unknown>>)
          );
        }
      }
      pushFrom(prebuiltRes);

      // If all parallel calls rejected, propagate the first rejection
      if (
        combinedRaw.length === 0 &&
        promptedRes.status === "rejected" &&
        turkishRes.status === "rejected"
      ) {
        throw turkishRes.reason;
      }
    }

    const seen = new Set<string>();
    const voices = combinedRaw
      .map((v) => extractVoiceDto(v))
      .filter((v) => {
        if (!v.id || seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      });

    res.json({
      voices,
      nextPageToken: null,
    });
  } catch (err) {
    const mapped = mapGeminiErrorToTurkish(err);
    console.error("[GET /api/voices]", mapped.code);
    res.status(mapped.status).json({
      code: mapped.code,
      message: mapped.message,
    });
  }
});

// Design a new persistent custom synthetic voice via Gemini Voices API
app.post("/api/voices/design", async (req: Request, res: Response) => {
  const client = getAudioAi();
  if (!client) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      message:
        "Sunucuda Gemini API anahtarı yapılandırılmamış. Lütfen Ayarlar > Gizli Bilgiler (Secrets) panelinden GEMINI_API_KEY ekleyin.",
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
  const gender = typeof body.gender === "string" ? body.gender.trim() : "";
  const ageGroup = typeof body.ageGroup === "string" ? body.ageGroup.trim() : "";
  const traits = Array.isArray(body.traits)
    ? body.traits.filter((t): t is string => typeof t === "string").slice(0, 10)
    : [];
  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 600) : "";

  if (!displayName) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Lütfen tasarlanacak özel ses için bir ad girin.",
    });
    return;
  }

  if (!ALLOWED_GENDERS[gender]) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Lütfen geçerli bir cinsiyet seçimi yapın (Kadın veya Erkek).",
    });
    return;
  }

  if (BLOCKED_AGE_GROUPS.has(ageGroup)) {
    res.status(400).json({
      code: "AGE_NOT_PERMITTED",
      message:
        "Model ve güvenlik politikaları gereği 18 yaş altı (Çocuk ve Ergen) ses tasarımı desteklenmemektedir. Lütfen yetişkin yaş gruplarından birini seçin.",
    });
    return;
  }

  if (!ALLOWED_AGE_GROUPS[ageGroup]) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Lütfen desteklenen bir yaş grubu seçin.",
    });
    return;
  }

  const promptText = buildVoiceDesignPrompt({
    gender,
    ageGroup,
    traits,
    description,
  });

  try {
    const created = await withTransientRetry(() =>
      client.voices.create({
        store: true,
        voice: {
          type: "prompted",
          model: DEFAULT_TTS_MODEL,
          display_name: displayName,
          gender: ALLOWED_GENDERS[gender],
          language_code: "tr-TR",
          accent: "Standart Türkiye Türkçesi",
          description:
            description ||
            `${gender === "female" ? "Kadın" : "Erkek"} · ${traits.join(", ") || "Doğal"}`,
          prompted: {
            input: promptText,
          },
        },
      })
    );

    const dto = extractVoiceDto(created as unknown as Record<string, unknown>);
    if (!dto.id) {
      res.status(502).json({
        code: "EMPTY_VOICE_ID",
        message:
          "Ses tasarlandı ancak API kalıcı bir ses kimliği (voice ID) döndürmedi. Lütfen tekrar deneyin.",
      });
      return;
    }

    res.status(201).json({
      voice: dto,
      designPrompt: promptText,
    });
  } catch (err) {
    const mapped = mapGeminiErrorToTurkish(err);
    console.error("[POST /api/voices/design]", mapped.code);
    res.status(mapped.status).json({
      code: mapped.code,
      message: mapped.message,
    });
  }
});

// Delete a user-owned stored custom voice (voice_*)
app.delete("/api/voices/:id", async (req: Request, res: Response) => {
  const client = getAudioAi();
  if (!client) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      message: "Sunucuda Gemini API anahtarı yapılandırılmamış.",
    });
    return;
  }

  const rawId = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!isValidVoiceId(rawId) || !rawId.startsWith("voice_")) {
    res.status(400).json({
      code: "INVALID_VOICE_ID",
      message:
        "Yalnızca kullanıcı tarafından oluşturulmuş özel sesler (voice_...) silinebilir.",
    });
    return;
  }

  try {
    await client.voices.delete(rawId);
    res.json({ deleted: true, id: rawId });
  } catch (err) {
    const mapped = mapGeminiErrorToTurkish(err);
    console.error("[DELETE /api/voices/:id]", mapped.code);
    res.status(mapped.status).json({
      code: mapped.code,
      message: mapped.message,
    });
  }
});

// Generate Turkish speech using Gemini Interactions API (v1beta)
app.post("/api/tts/generate", async (req: Request, res: Response) => {
  const client = getAudioAi();
  if (!client) {
    res.status(503).json({
      code: "MISSING_API_KEY",
      message:
        "Sunucuda Gemini API anahtarı yapılandırılmamış. Lütfen Ayarlar > Gizli Bilgiler (Secrets) panelinden GEMINI_API_KEY ekleyin.",
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const mode = body.mode === "preview" ? "preview" : "full";
  const rawText = typeof body.text === "string" ? body.text : "";
  const textToSpeak = (mode === "preview" && !rawText.trim()
    ? PREVIEW_SAMPLE_TEXT
    : rawText
  ).trim();

  if (!textToSpeak) {
    res.status(400).json({
      code: "EMPTY_TEXT",
      message: "Seslendirme üretmek için lütfen metin editörüne Türkçe metin girin.",
    });
    return;
  }

  if (textToSpeak.length > 3500) {
    res.status(400).json({
      code: "TEXT_TOO_LONG",
      message:
        "Tek istekte en fazla 3.500 karakter gönderilebilir. Uzun metinler cümle sınırlarından bölünerek işlenmelidir.",
    });
    return;
  }

  const requestedModel =
    typeof body.model === "string" ? body.model.trim() : DEFAULT_TTS_MODEL;
  const model = ALLOWED_TTS_MODELS.has(requestedModel)
    ? requestedModel
    : DEFAULT_TTS_MODEL;

  const voiceId = typeof body.voiceId === "string" ? body.voiceId.trim() : "";
  if (!isValidVoiceId(voiceId)) {
    res.status(400).json({
      code: "INVALID_VOICE_ID",
      message: "Lütfen geçerli bir ses profili veya hazır ses seçin.",
    });
    return;
  }

  const rawStyle = typeof body.style === "string" ? body.style : "";
  const styleInstruction = sanitizeStyleInstruction(rawStyle);

  try {
    const interaction = await withTransientRetry(() =>
      client.interactions.create({
        model,
        input: [
          {
            type: "text",
            text: textToSpeak,
            annotations: [
              {
                type: "speech_metadata",
                style: styleInstruction,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: "tr-TR",
              voice: voiceId,
            },
          ],
        },
        store: false,
      })
    );

    const outputAudio = interaction.output_audio;
    if (!outputAudio || !outputAudio.data) {
      // Fallback check across steps if trailing convenience property wasn't populated
      let foundAudio: { data: string; mimeType: string } | null = null;
      if (Array.isArray(interaction.steps)) {
        for (let i = interaction.steps.length - 1; i >= 0; i--) {
          const step = interaction.steps[i] as unknown as {
            type?: string;
            content?: Array<{
              type?: string;
              data?: string;
              mime_type?: string;
            }>;
          };
          if (step?.type === "model_output" && Array.isArray(step.content)) {
            for (const part of step.content) {
              if (part?.type === "audio" && part.data) {
                foundAudio = {
                  data: part.data,
                  mimeType: part.mime_type || "audio/wav",
                };
                break;
              }
            }
          }
          if (foundAudio) break;
        }
      }

      if (!foundAudio) {
        res.status(502).json({
          code: "EMPTY_AUDIO",
          message:
            "API boş bir ses yanıtı döndürdü. Metni, performans talimatını veya seçili sesi kontrol edip yeniden deneyin.",
        });
        return;
      }

      res.json({
        audioBase64: foundAudio.data,
        mimeType: foundAudio.mimeType,
        model,
        voiceId,
        styleUsed: styleInstruction,
      });
      return;
    }

    res.json({
      audioBase64: outputAudio.data,
      mimeType: outputAudio.mime_type || "audio/wav",
      model,
      voiceId,
      styleUsed: styleInstruction,
    });
  } catch (err) {
    const mapped = mapGeminiErrorToTurkish(err);
    console.error(`[POST /api/tts/generate] model=${model} code=${mapped.code}`);
    res.status(mapped.status).json({
      code: mapped.code,
      message: mapped.message,
    });
  }
});

// Unknown API routes return clean JSON 404
app.all("/api/*", (_req: Request, res: Response) => {
  res.status(404).json({
    code: "NOT_FOUND",
    message: "İstenen API uç noktası bulunamadı.",
  });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TR Voice Studio sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  });
}

startServer().catch((err) => {
  console.error("Sunucu başlatılamadı:", err);
  process.exit(1);
});
