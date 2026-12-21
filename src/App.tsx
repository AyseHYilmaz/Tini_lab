import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AudioControlSettings,
  GenerationResultMeta,
  PerformancePresetId,
  PronunciationEntry,
  StoredHistoryItem,
  StudioSection,
  TtsModelId,
  VoiceCatalogItem,
  VoiceMode,
  VoiceProfile,
} from "./types/studio";
import {
  DEFAULT_AUDIO_CONTROLS,
  DEFAULT_PREVIEW_SENTENCE,
  DEFAULT_TURKISH_SAMPLE_TEXT,
  PERFORMANCE_PRESETS,
  buildStyleInstruction,
  translateGenderLabel,
} from "./lib/presets";
import {
  type DecodedPcm,
  applyPronunciationDictionary,
  base64ToArrayBuffer,
  encodeMonoPcmToMp3,
  encodeMonoPcmToWav,
  extractWaveformPeaks,
  mergePcmSegments,
  parseWavToMonoPcm,
  processAudioSpeedPitch,
  splitTurkishTextIntoChunks,
  triggerBlobDownload,
} from "./lib/audioEngine";
import {
  clearAllHistoryItems,
  deleteHistoryItem,
  listHistoryItems,
  loadDictionary,
  loadVoiceProfiles,
  saveDictionary,
  saveHistoryItem,
  saveVoiceProfiles,
} from "./lib/storage";
import { Header } from "./components/Header";
import { ApiConnectionPanel } from "./components/ApiConnectionPanel";
import { createApiSession, type ApiSession } from "./lib/apiSession";
import { TextEditorPanel } from "./components/TextEditorPanel";
import { VoiceProfilesPanel } from "./components/VoiceProfilesPanel";
import { AdvancedSettingsPanel } from "./components/AdvancedSettingsPanel";
import { AudioPreviewPanel } from "./components/AudioPreviewPanel";
import { BatchQueuePanel } from "./components/BatchQueuePanel";
import { HistoryPanel } from "./components/HistoryPanel";

export default function App() {
  const [activeSection, setActiveSection] = useState<StudioSection>("editor");
  const [apiSession, setApiSession] = useState<ApiSession | null>(null);
  const sessionRef = useRef<ApiSession | null>(null);
  const generatingRef = useRef(false);
  const [profiles, setProfiles] = useState<VoiceProfile[]>(() => loadVoiceProfiles());
  const initialProfile = profiles[0];

  // Editor & performance state
  const [text, setText] = useState<string>(DEFAULT_TURKISH_SAMPLE_TEXT);
  const [performanceNote, setPerformanceNote] = useState<string>(() => initialProfile?.performanceNote ?? "");
  const [model, setModel] = useState<TtsModelId>("gemini-3.8-flash-tts");
  const [presetId, setPresetId] = useState<PerformancePresetId>(() => initialProfile?.presetId ?? "kurumsal");
  const [controls, setControls] = useState<AudioControlSettings>(
    () => ({ ...(initialProfile?.controls ?? DEFAULT_AUDIO_CONTROLS) })
  );
  const [dictionary, setDictionary] = useState<PronunciationEntry[]>(() =>
    loadDictionary()
  );

  // Voices & profiles state
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("profiles");
  const [catalogVoices, setCatalogVoices] = useState<VoiceCatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [activeProfileId, setActiveProfileId] = useState<string | null>(() => initialProfile?.id ?? null);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => initialProfile?.voiceId ?? "charon");
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(() => initialProfile?.name ?? "Kurumsal Erkek");
  const [selectedVoiceType, setSelectedVoiceType] = useState<string>(() => initialProfile?.voiceType ?? "prebuilt");

  // Audio synthesis & playback state
  const rawPcmRef = useRef<DecodedPcm | null>(null);
  const processedPcmRef = useRef<DecodedPcm | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const lastRunRef = useRef<{ text: string; mode: "preview" | "full" } | null>(
    null
  );

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [processedWavBlob, setProcessedWavBlob] = useState<Blob | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [actualDurationSec, setActualDurationSec] = useState<number>(0);
  const [activeMeta, setActiveMeta] = useState<GenerationResultMeta | null>(
    null
  );

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationMode, setGenerationMode] = useState<
    "preview" | "full" | null
  >(null);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(
    null
  );
  const [progressText, setProgressText] = useState<string>("");
  const [progressRatio, setProgressRatio] = useState<number>(0);
  const [isReprocessingDsp, setIsReprocessingDsp] = useState<boolean>(false);
  const [isEncodingMp3, setIsEncodingMp3] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Local history state (IndexedDB)
  const [history, setHistory] = useState<StoredHistoryItem[]>([]);

  // Persist profiles & dictionary locally
  useEffect(() => {
    saveVoiceProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveDictionary(dictionary);
  }, [dictionary]);

  // Revoke previous object URL safely on unmount
  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
    };
  }, []);

  // Load saved IndexedDB history on boot
  useEffect(() => {
    void listHistoryItems().then((items) => setHistory(items));
  }, []);

  const connectApi = (key: string) => {
    sessionRef.current?.close();
    const next = createApiSession(key);
    sessionRef.current = next;
    setApiSession(next);
    setCatalogVoices([]);
    setCatalogError(null);
  };

  const disconnectApi = () => {
    sessionRef.current?.close();
    sessionRef.current = null;
    setApiSession(null);
    setCatalogVoices([]);
    setCatalogLoading(false);
    setCatalogError(null);
  };

  useEffect(() => () => sessionRef.current?.close(), []);

  // Never call Google on startup. Load the catalog only after the user connects.
  const fetchVoiceCatalog = useCallback(async () => {
    if (!apiSession?.isActive()) return;
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const resp = await apiSession.request("/api/voices");
      const data = (await resp.json().catch(() => ({}))) as {
        voices?: VoiceCatalogItem[];
        message?: string;
      };
      if (!apiSession.isActive()) return;
      if (!resp.ok) {
        setCatalogError(data.message || "Gemini ses kütüphanesi yüklenemedi.");
        return;
      }
      setCatalogVoices(Array.isArray(data.voices) ? data.voices : []);
    } catch {
      if (apiSession.isActive()) setCatalogError("Sunucuyla bağlantı kurulamadı.");
    } finally {
      if (apiSession.isActive()) setCatalogLoading(false);
    }
  }, [apiSession]);

  useEffect(() => { void fetchVoiceCatalog(); }, [fetchVoiceCatalog]);

  // Apply processed PCM to player state
  const commitProcessedPcm = useCallback((pcm: DecodedPcm) => {
    processedPcmRef.current = pcm;
    const wavBuffer = encodeMonoPcmToWav(pcm.samples, pcm.sampleRate);
    const wavBlob = new Blob([wavBuffer], { type: "audio/wav" });
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(wavBlob);
    activeUrlRef.current = nextUrl;

    setProcessedWavBlob(wavBlob);
    setAudioUrl(nextUrl);
    setActualDurationSec(pcm.samples.length / pcm.sampleRate);
    setWaveformPeaks(extractWaveformPeaks(pcm.samples, 112));
    return wavBlob;
  }, []);

  // Re-run exact SoundTouch WSOLA DSP when user tweaks speed/pitch after generation
  const dspTimerRef = useRef<number | null>(null);
  const lastDspKeyRef = useRef<string>("1.00|0.0");

  useEffect(() => {
    const dspKey = `${controls.speed.toFixed(2)}|${controls.pitchSemitones.toFixed(1)}`;
    if (!rawPcmRef.current || dspKey === lastDspKeyRef.current) return;

    if (dspTimerRef.current) window.clearTimeout(dspTimerRef.current);
    setIsReprocessingDsp(true);
    dspTimerRef.current = window.setTimeout(() => {
      try {
        const base = rawPcmRef.current;
        if (!base) return;
        const processed = processAudioSpeedPitch(
          base,
          controls.speed,
          controls.pitchSemitones
        );
        commitProcessedPcm(processed);
        lastDspKeyRef.current = dspKey;
      } catch {
        setErrorMessage(
          "Hız veya perde işleme sırasında bir hata oluştu. Lütfen varsayılan değerlerle yeniden deneyin."
        );
      } finally {
        setIsReprocessingDsp(false);
      }
    }, 140);

    return () => {
      if (dspTimerRef.current) window.clearTimeout(dspTimerRef.current);
    };
  }, [controls.speed, controls.pitchSemitones, commitProcessedPcm]);

  const activePresetLabel = useMemo(() => {
    return (
      PERFORMANCE_PRESETS.find((p) => p.id === presetId)?.label ||
      "Özel anlatım"
    );
  }, [presetId]);

  const styleInstruction = useMemo(
    () => buildStyleInstruction(presetId, controls, performanceNote),
    [presetId, controls, performanceNote]
  );

  // Navigation handler
  const handleNavigate = (section: StudioSection) => {
    setActiveSection(section);
    const el = document.getElementById(`section-${section}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Core speech synthesis routine
  const executeSynthesis = useCallback(
    async (opts: {
      mode: "preview" | "full";
      textOverride?: string;
      voiceIdOverride?: string;
      voiceNameOverride?: string;
    }) => {
      if (!apiSession?.isActive()) {
        setErrorMessage("Önce kendi Gemini API anahtarınızı bağlayın.");
        return;
      }
      if (generatingRef.current) return;
      const targetVoiceId = opts.voiceIdOverride || selectedVoiceId;
      const targetVoiceName = opts.voiceNameOverride || selectedVoiceName;
      if (!targetVoiceId) {
        setErrorMessage("Lütfen önce bir ses profili veya hazır ses seçin.");
        return;
      }

      const sourceText = (
        opts.textOverride !== undefined ? opts.textOverride : text
      ).trim();

      let payloadText = sourceText;
      if (opts.mode === "preview") {
        if (!payloadText) {
          payloadText = DEFAULT_PREVIEW_SENTENCE;
        } else {
          const firstSentenceMatch = payloadText.match(
            /^[^.!?…]+[.!?…]?/u
          );
          const candidate = (firstSentenceMatch?.[0] || payloadText).trim();
          payloadText =
            candidate.length > 220
              ? candidate.slice(0, 220).trim()
              : candidate.length < 18
                ? DEFAULT_PREVIEW_SENTENCE
                : candidate;
        }
      }

      if (!payloadText) {
        setErrorMessage(
          "Seslendirme üretmek için lütfen metin editörüne Türkçe bir metin girin."
        );
        return;
      }

      const spokenPayload = applyPronunciationDictionary(
        payloadText,
        dictionary
      );
      const chunks =
        opts.mode === "preview"
          ? [spokenPayload]
          : splitTurkishTextIntoChunks(spokenPayload, 1400);

      generatingRef.current = true;
      setErrorMessage(null);
      setIsGenerating(true);
      setGenerationMode(opts.mode);
      if (opts.voiceIdOverride) setPreviewingVoiceId(opts.voiceIdOverride);
      setProgressRatio(0.08);
      setProgressText(
        opts.mode === "preview"
          ? `${targetVoiceName} için önizleme üretiliyor…`
          : chunks.length > 1
            ? `Bölüm 1 / ${chunks.length} üretiliyor…`
            : "Türkçe ses üretiliyor…"
      );

      try {
        const segments: DecodedPcm[] = [];
        for (let i = 0; i < chunks.length; i++) {
          if (chunks.length > 1) {
            setProgressText(`Bölüm ${i + 1} / ${chunks.length} üretiliyor…`);
          }
          setProgressRatio((i + 0.35) / chunks.length);

          const resp = await apiSession.request("/api/tts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: chunks[i],
              voiceId: targetVoiceId,
              model,
              style: styleInstruction,
              mode: opts.mode,
            }),
          });

          const data = (await resp.json().catch(() => ({}))) as {
            audioBase64?: string;
            mimeType?: string;
            styleUsed?: string;
            message?: string;
          };

          if (!apiSession.isActive()) return;
          if (!resp.ok || !data.audioBase64) {
            setErrorMessage(
              data.message ||
                "Ses üretimi sırasında beklenmeyen bir API hatası oluştu."
            );
            return;
          }

          const wavBuf = base64ToArrayBuffer(data.audioBase64);
          const decoded = parseWavToMonoPcm(
            wavBuf,
            data.mimeType || "audio/wav"
          );
          segments.push(decoded);
          setProgressRatio((i + 1) / chunks.length);
        }

        const merged = mergePcmSegments(segments, 180);
        rawPcmRef.current = merged;

        const processed = processAudioSpeedPitch(
          merged,
          controls.speed,
          controls.pitchSemitones
        );
        lastDspKeyRef.current = `${controls.speed.toFixed(2)}|${controls.pitchSemitones.toFixed(1)}`;
        const finalWavBlob = commitProcessedPcm(processed);
        const durationSec = processed.samples.length / processed.sampleRate;

        const meta: GenerationResultMeta = {
          id: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          text: payloadText,
          excerpt:
            payloadText.replace(/\s+/g, " ").trim().slice(0, 96) +
            (payloadText.length > 96 ? "…" : ""),
          voiceId: targetVoiceId,
          voiceName: targetVoiceName,
          model,
          presetId,
          presetLabel: activePresetLabel,
          styleInstruction,
          durationSec,
          sampleRate: processed.sampleRate,
          chunkCount: chunks.length,
          controls: { ...controls },
          mode: opts.mode,
          createdAt: new Date().toISOString(),
        };

        setActiveMeta(meta);
        lastRunRef.current = { text: payloadText, mode: opts.mode };

        // Save to local IndexedDB history
        const record: StoredHistoryItem = { ...meta, wavBlob: finalWavBlob };
        await saveHistoryItem(record);
        setHistory((prev) => [record, ...prev.filter((h) => h.id !== record.id)].slice(0, 30));

        // Scroll preview softly into view if generating from editor header
        if (opts.mode === "full") {
          setActiveSection("preview");
        }
      } catch {
        if (apiSession.isActive()) setErrorMessage(
          "Ses sunucusuyla iletişim kurulamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin."
        );
      } finally {
        generatingRef.current = false;
        setIsGenerating(false);
        setGenerationMode(null);
        setPreviewingVoiceId(null);
        setProgressText("");
        setProgressRatio(0);
      }
    },
    [
      apiSession,
      activePresetLabel,
      commitProcessedPcm,
      controls,
      dictionary,
      model,
      presetId,
      selectedVoiceId,
      selectedVoiceName,
      styleInstruction,
      text,
    ]
  );

  // Voice profile actions
  const handleSelectProfile = (profile: VoiceProfile) => {
    setActiveProfileId(profile.id);
    setSelectedVoiceId(profile.voiceId);
    setSelectedVoiceName(profile.name);
    setSelectedVoiceType(profile.voiceType);
    setPresetId(profile.presetId);
    setPerformanceNote(profile.performanceNote || "");
    setControls({ ...profile.controls });
  };

  const handleSelectCatalogVoice = (voice: {
    id: string;
    displayName: string;
    type: string;
  }) => {
    setActiveProfileId(null);
    setSelectedVoiceId(voice.id);
    setSelectedVoiceName(voice.displayName);
    setSelectedVoiceType(voice.type);
  };

  const handleSaveCurrentAsProfile = (name: string) => {
    const now = new Date().toISOString();
    const newProfile: VoiceProfile = {
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      voiceId: selectedVoiceId,
      voiceDisplayName: selectedVoiceName,
      voiceType: selectedVoiceType,
      presetId,
      performanceNote,
      controls: { ...controls },
      createdAt: now,
      updatedAt: now,
    };
    setProfiles((prev) => [newProfile, ...prev]);
    setActiveProfileId(newProfile.id);
    setVoiceMode("profiles");
  };

  const handleDuplicateProfile = (profileId: string) => {
    const src = profiles.find((p) => p.id === profileId);
    if (!src) return;
    const now = new Date().toISOString();
    const copy: VoiceProfile = {
      ...src,
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (Kopya)`,
      isDefaultPreset: false,
      controls: { ...src.controls },
      createdAt: now,
      updatedAt: now,
    };
    setProfiles((prev) => [copy, ...prev]);
    setActiveProfileId(copy.id);
  };

  const handleRenameProfile = (profileId: string, newName: string) => {
    const now = new Date().toISOString();
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === profileId ? { ...p, name: newName, updatedAt: now } : p
      )
    );
    if (activeProfileId === profileId) {
      setSelectedVoiceName(newName);
    }
  };

  const handleDeleteProfile = (profileId: string) => {
    setProfiles((prev) => prev.filter((p) => p.id !== profileId));
    if (activeProfileId === profileId) {
      setActiveProfileId(null);
    }
  };

  const handleVoiceDesigned = (voice: VoiceCatalogItem, name: string) => {
    const now = new Date().toISOString();
    setCatalogVoices((prev) => [
      voice,
      ...prev.filter((v) => v.id !== voice.id),
    ]);
    const savedProfile: VoiceProfile = {
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      voiceId: voice.id,
      voiceDisplayName: name,
      voiceType: "prompted",
      description: voice.description,
      genderLabel: translateGenderLabel(voice.gender),
      presetId,
      performanceNote,
      controls: { ...controls },
      createdAt: now,
      updatedAt: now,
    };
    setProfiles((prev) => [savedProfile, ...prev]);
    setActiveProfileId(savedProfile.id);
    setSelectedVoiceId(voice.id);
    setSelectedVoiceName(name);
    setSelectedVoiceType("prompted");
  };

  const handleDeleteCustomVoice = async (voiceId: string) => {
    if (!apiSession?.isActive()) return;
    try {
      const resp = await apiSession.request(`/api/voices/${encodeURIComponent(voiceId)}`, {
        method: "DELETE",
      });
      const data = (await resp.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!apiSession.isActive()) return;
      if (!resp.ok) {
        setErrorMessage(data.message || "Özel ses silinemedi.");
        return;
      }
      setCatalogVoices((prev) => prev.filter((v) => v.id !== voiceId));
      setProfiles((prev) => prev.filter((p) => p.voiceId !== voiceId));
      if (selectedVoiceId === voiceId) {
        const fallback = profiles.find((p) => p.voiceId !== voiceId);
        if (fallback) {
          handleSelectProfile(fallback);
        }
      }
    } catch {
      setErrorMessage("Özel ses silinirken sunucu hatası oluştu.");
    }
  };

  // Download exports
  const handleDownloadWav = () => {
    if (!processedWavBlob) return;
    const slug = (activeMeta?.voiceName || "tr-voice")
      .toLocaleLowerCase("tr-TR")
      .replace(/[^a-z0-9çğıöşü]+/g, "-")
      .replace(/^-|-$/g, "");
    triggerBlobDownload(
      processedWavBlob,
      `${slug || "tr-voice"}-${Date.now().toString().slice(-6)}.wav`
    );
  };

  const handleDownloadMp3 = () => {
    const pcm = processedPcmRef.current;
    if (!pcm) return;
    setIsEncodingMp3(true);
    // Defer briefly so button spinner renders cleanly
    window.setTimeout(() => {
      try {
        const mp3Blob = encodeMonoPcmToMp3(pcm, 128);
        const slug = (activeMeta?.voiceName || "tr-voice")
          .toLocaleLowerCase("tr-TR")
          .replace(/[^a-z0-9çğıöşü]+/g, "-")
          .replace(/^-|-$/g, "");
        triggerBlobDownload(
          mp3Blob,
          `${slug || "tr-voice"}-${Date.now().toString().slice(-6)}.mp3`
        );
      } catch {
        setErrorMessage(
          "MP3 kodlama işlemi başarısız oldu. Dilerseniz WAV İndir seçeneğini kullanabilirsiniz."
        );
      } finally {
        setIsEncodingMp3(false);
      }
    }, 20);
  };

  // History actions
  const handleLoadHistoryItem = async (item: StoredHistoryItem) => {
    try {
      const arrayBuf = await item.wavBlob.arrayBuffer();
      const pcm = parseWavToMonoPcm(arrayBuf, "audio/wav");
      rawPcmRef.current = pcm;
      lastDspKeyRef.current = `${item.controls.speed.toFixed(2)}|${item.controls.pitchSemitones.toFixed(1)}`;
      commitProcessedPcm(pcm);
      setActiveMeta(item);
      setText(item.text);
      setControls({ ...item.controls });
      setPresetId(item.presetId);
      setModel(item.model);
      setSelectedVoiceId(item.voiceId);
      setSelectedVoiceName(item.voiceName);
      lastRunRef.current = { text: item.text, mode: item.mode };
      handleNavigate("preview");
    } catch {
      setErrorMessage("Geçmişteki ses kaydı çözümlenemedi.");
    }
  };

  const handleDeleteHistoryItem = async (id: string) => {
    await deleteHistoryItem(id);
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAllHistory = async () => {
    await clearAllHistoryItems();
    setHistory([]);
  };

  const handleSaveBatchItemToHistory = useCallback(
    async (payload: {
      label: string;
      text: string;
      durationSec: number;
      sampleRate: number;
      chunkCount: number;
      wavBlob: Blob;
    }) => {
      const item: StoredHistoryItem = {
        id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: payload.text,
        excerpt: `${payload.label}: ${payload.text.replace(/\s+/g, " ").trim().slice(0, 72)}`,
        voiceId: selectedVoiceId,
        voiceName: selectedVoiceName,
        model,
        presetId,
        presetLabel: activePresetLabel,
        styleInstruction,
        durationSec: payload.durationSec,
        sampleRate: payload.sampleRate,
        chunkCount: payload.chunkCount,
        controls: { ...controls },
        mode: "full",
        createdAt: new Date().toISOString(),
        wavBlob: payload.wavBlob,
      };
      await saveHistoryItem(item);
      setHistory((prev) => [item, ...prev].slice(0, 30));
    },
    [
      activePresetLabel,
      controls,
      model,
      presetId,
      selectedVoiceId,
      selectedVoiceName,
      styleInstruction,
    ]
  );

  const handleResetSettings = () => {
    setPresetId("kurumsal");
    setPerformanceNote("");
    setControls({ ...DEFAULT_AUDIO_CONTROLS });
  };

  const canGenerate = Boolean(apiSession?.isActive() && text.trim() && selectedVoiceId);
  const canRegenerate = Boolean(
    apiSession?.isActive() && (lastRunRef.current?.text || text.trim()) && selectedVoiceId
  );

  return (
    <div className="min-h-screen bg-[#0B0C10] text-[#EEF0F6]">
      <Header
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onGeneratePrimary={() => void executeSynthesis({ mode: "full" })}
        isGenerating={isGenerating}
        canGenerate={canGenerate}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <ApiConnectionPanel
          connected={Boolean(apiSession?.isActive())}
          loading={catalogLoading}
          error={catalogError}
          onConnect={connectApi}
          onDisconnect={disconnectApi}
        />
        {/* Primary 2-Column Studio Deck */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Workspace: Text Editor + Audio Preview */}
          <div className="space-y-6 lg:col-span-7 xl:col-span-8">
            <TextEditorPanel
              text={text}
              onTextChange={setText}
              performanceNote={performanceNote}
              onPerformanceNoteChange={setPerformanceNote}
              model={model}
              onModelChange={setModel}
              speed={controls.speed}
              activeVoiceName={selectedVoiceName}
              activeVoiceId={selectedVoiceId}
              dictionary={dictionary}
              onDictionaryChange={setDictionary}
              onError={(msg) => setErrorMessage(msg)}
            />

            <AudioPreviewPanel
              audioUrl={audioUrl}
              waveformPeaks={waveformPeaks}
              actualDurationSec={actualDurationSec}
              activeMeta={activeMeta}
              isGenerating={isGenerating}
              generationMode={generationMode}
              progressText={progressText}
              progressRatio={progressRatio}
              isEncodingMp3={isEncodingMp3}
              isReprocessingDsp={isReprocessingDsp}
              errorMessage={errorMessage}
              onDismissError={() => setErrorMessage(null)}
              canGenerate={canGenerate}
              canRegenerate={canRegenerate}
              onPreview={() => void executeSynthesis({ mode: "preview" })}
              onGenerate={() => void executeSynthesis({ mode: "full" })}
              onRegenerate={() =>
                void executeSynthesis({
                  mode: lastRunRef.current?.mode || "full",
                  textOverride: lastRunRef.current?.text || text,
                })
              }
              onDownloadWav={handleDownloadWav}
              onDownloadMp3={handleDownloadMp3}
            />
          </div>

          {/* Right Inspector: Voice Profiles + Advanced Audio Controls */}
          <div className="space-y-6 lg:col-span-5 xl:col-span-4">
            <VoiceProfilesPanel
              apiSession={apiSession}
              mode={voiceMode}
              onModeChange={setVoiceMode}
              catalogVoices={catalogVoices}
              catalogLoading={catalogLoading}
              catalogError={catalogError}
              onRefreshCatalog={() => void fetchVoiceCatalog()}
              selectedVoiceId={selectedVoiceId}
              selectedVoiceName={selectedVoiceName}
              selectedVoiceType={selectedVoiceType}
              onSelectVoice={handleSelectCatalogVoice}
              onPreviewVoice={(voiceId, voiceName) =>
                void executeSynthesis({
                  mode: "preview",
                  textOverride: DEFAULT_PREVIEW_SENTENCE,
                  voiceIdOverride: voiceId,
                  voiceNameOverride: voiceName,
                })
              }
              previewingVoiceId={previewingVoiceId}
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelectProfile={handleSelectProfile}
              onSaveCurrentAsProfile={handleSaveCurrentAsProfile}
              onDuplicateProfile={handleDuplicateProfile}
              onRenameProfile={handleRenameProfile}
              onDeleteProfile={handleDeleteProfile}
              onVoiceDesigned={handleVoiceDesigned}
              onDeleteCustomVoice={handleDeleteCustomVoice}
              onError={(msg) => setErrorMessage(msg)}
            />

            <AdvancedSettingsPanel
              presetId={presetId}
              onPresetChange={setPresetId}
              controls={controls}
              onControlsChange={setControls}
              performanceNote={performanceNote}
              hasGeneratedAudio={Boolean(rawPcmRef.current)}
              isReprocessingDsp={isReprocessingDsp}
              onReset={handleResetSettings}
            />
          </div>
        </div>

        {/* Batch Processing Queue */}
        <BatchQueuePanel
          apiSession={apiSession}
          activeVoiceId={selectedVoiceId}
          activeVoiceName={selectedVoiceName}
          model={model}
          presetId={presetId}
          presetLabel={activePresetLabel}
          styleInstruction={styleInstruction}
          controls={controls}
          dictionary={dictionary}
          onSaveToHistory={handleSaveBatchItemToHistory}
          onError={(msg) => {
            setErrorMessage(msg);
            const previewEl = document.getElementById("section-preview");
            if (previewEl) {
              previewEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }}
        />

        {/* Local Generation History */}
        <HistoryPanel
          items={history}
          activeId={activeMeta?.id ?? null}
          onLoadItem={(item) => void handleLoadHistoryItem(item)}
          onDeleteItem={(id) => void handleDeleteHistoryItem(id)}
          onClearAll={() => void handleClearAllHistory()}
        />
      </main>
    </div>
  );
}
