import type { ApiSession } from "../lib/apiSession";
import { useMemo, useRef, useState } from "react";
import {
  Copy,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
} from "lucide-react";
import type {
  DesignAgeGroup,
  DesignGender,
  VoiceCatalogItem,
  VoiceMode,
  VoiceProfile,
} from "../types/studio";
import {
  ACCENT_OPTIONS,
  DESIGN_AGE_GROUPS,
  VOICE_TRAITS,
  translateGenderLabel,
  translatePitchLabel,
} from "../lib/presets";
import { base64ToArrayBuffer } from "../lib/audioEngine";

interface VoiceProfilesPanelProps {
  apiSession: ApiSession | null;
  mode: VoiceMode;
  onModeChange: (mode: VoiceMode) => void;
  catalogVoices: VoiceCatalogItem[];
  catalogLoading: boolean;
  catalogError: string | null;
  onRefreshCatalog: () => void;
  selectedVoiceId: string;
  selectedVoiceName: string;
  selectedVoiceType: "prebuilt" | "prompted" | string;
  onSelectVoice: (voice: {
    id: string;
    displayName: string;
    type: string;
    description?: string;
    genderLabel?: string;
  }) => void;
  onPreviewVoice: (voiceId: string, voiceName: string) => void;
  previewingVoiceId: string | null;
  profiles: VoiceProfile[];
  activeProfileId: string | null;
  onSelectProfile: (profile: VoiceProfile) => void;
  onSaveCurrentAsProfile: (name: string) => void;
  onDuplicateProfile: (profileId: string) => void;
  onRenameProfile: (profileId: string, newName: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onVoiceDesigned: (voice: VoiceCatalogItem, name: string) => void;
  onDeleteCustomVoice: (voiceId: string) => Promise<void>;
  onError: (msg: string) => void;
}

export function VoiceProfilesPanel({
  apiSession,
  mode,
  onModeChange,
  catalogVoices,
  catalogLoading,
  catalogError,
  onRefreshCatalog,
  selectedVoiceId,
  selectedVoiceName,
  onSelectVoice,
  onPreviewVoice,
  previewingVoiceId,
  profiles,
  activeProfileId,
  onSelectProfile,
  onSaveCurrentAsProfile,
  onDuplicateProfile,
  onRenameProfile,
  onDeleteProfile,
  onVoiceDesigned,
  onDeleteCustomVoice,
  onError,
}: VoiceProfilesPanelProps) {
  // Catalog filters
  const [searchQuery, setSearchQuery] = useState("");
  const [genderFilter, setGenderFilter] = useState<string>("all");
  const [pitchFilter, setPitchFilter] = useState<string>("all");

  // Save profile inline UI
  const [newProfileName, setNewProfileName] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);

  // Rename profile inline state
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState<
    string | null
  >(null);
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = useState<
    string | null
  >(null);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);

  // Voice Design form
  const [designName, setDesignName] = useState("");
  const [designGender, setDesignGender] = useState<DesignGender>("female");
  const [designAge, setDesignAge] = useState<DesignAgeGroup>("adult");
  const [designTraits, setDesignTraits] = useState<string[]>(["Doğal", "Sıcak"]);
  const [designAccent, setDesignAccent] = useState<string>(ACCENT_OPTIONS[0]);
  const [designDescription, setDesignDescription] = useState("");
  const [isDesigning, setIsDesigning] = useState(false);
  const [lastDesignedVoice, setLastDesignedVoice] =
    useState<VoiceCatalogItem | null>(null);

  // Sample audio playback inside voice panel
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSampleId, setPlayingSampleId] = useState<string | null>(null);

  const stopSamplePlayback = () => {
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      if (sampleAudioRef.current.src.startsWith("blob:")) {
        URL.revokeObjectURL(sampleAudioRef.current.src);
      }
      sampleAudioRef.current = null;
    }
    setPlayingSampleId(null);
  };

  const playBase64Sample = (
    id: string,
    data: string,
    mimeType = "audio/wav"
  ) => {
    if (playingSampleId === id) {
      stopSamplePlayback();
      return;
    }
    stopSamplePlayback();
    try {
      const buf = base64ToArrayBuffer(data);
      const blob = new Blob([buf], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      sampleAudioRef.current = audio;
      setPlayingSampleId(id);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPlayingSampleId(null);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setPlayingSampleId(null);
        onError("Ses örneği oynatılamadı.");
      };
      void audio.play().catch(() => {
        setPlayingSampleId(null);
      });
    } catch {
      setPlayingSampleId(null);
      onError("Ses örneği çözümlenemedi.");
    }
  };

  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr-TR");
    return catalogVoices.filter((v) => {
      if (genderFilter !== "all" && v.gender.toLowerCase() !== genderFilter) {
        return false;
      }
      if (pitchFilter !== "all" && v.pitch.toLowerCase() !== pitchFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.displayName.toLocaleLowerCase("tr-TR").includes(q) ||
        v.description.toLocaleLowerCase("tr-TR").includes(q) ||
        v.persona.toLocaleLowerCase("tr-TR").includes(q) ||
        v.context.toLocaleLowerCase("tr-TR").includes(q) ||
        v.id.toLocaleLowerCase("tr-TR").includes(q)
      );
    });
  }, [catalogVoices, genderFilter, pitchFilter, searchQuery]);

  const customVoices = useMemo(
    () => catalogVoices.filter((v) => v.type === "prompted"),
    [catalogVoices]
  );

  const toggleTrait = (trait: string) => {
    setDesignTraits((prev) =>
      prev.includes(trait)
        ? prev.filter((t) => t !== trait)
        : prev.length < 5
          ? [...prev, trait]
          : prev
    );
  };

  const handleDesignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiSession?.isActive()) { onError("Önce kendi Gemini API anahtarınızı bağlayın."); return; }
    const cleanName = designName.trim();
    if (!cleanName) {
      onError("Lütfen tasarlanacak özel ses için bir ad girin.");
      return;
    }

    setIsDesigning(true);
    try {
      const resp = await apiSession.request("/api/voices/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: cleanName,
          gender: designGender,
          ageGroup: designAge,
          traits: designTraits,
          accent: designAccent,
          description: designDescription.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        voice?: VoiceCatalogItem;
        message?: string;
      };
      if (!apiSession.isActive()) return;
      if (!resp.ok || !data.voice) {
        onError(
          data.message ||
            "Özel ses tasarımı sırasında beklenmeyen bir hata oluştu."
        );
        return;
      }

      setLastDesignedVoice(data.voice);
      onVoiceDesigned(data.voice, cleanName);
      setDesignName("");
      setDesignDescription("");
      if (data.voice.sampleAudio?.data) {
        playBase64Sample(
          data.voice.id,
          data.voice.sampleAudio.data,
          data.voice.sampleAudio.mimeType
        );
      }
    } catch {
      onError(
        "Sunucuyla bağlantı kurulamadı. Lütfen internet bağlantınızı kontrol edip yeniden deneyin."
      );
    } finally {
      setIsDesigning(false);
    }
  };

  const handleSaveProfileSubmit = () => {
    const clean = newProfileName.trim() || `${selectedVoiceName} Profili`;
    onSaveCurrentAsProfile(clean);
    setNewProfileName("");
    setShowSaveForm(false);
  };

  const handleConfirmRename = (id: string) => {
    const clean = editingName.trim();
    if (clean) {
      onRenameProfile(id, clean);
    }
    setEditingProfileId(null);
    setEditingName("");
  };

  const handleDeleteCustom = async (id: string) => {
    setDeletingCustomId(id);
    try {
      await onDeleteCustomVoice(id);
      setConfirmDeleteCustomId(null);
    } finally {
      setDeletingCustomId(null);
    }
  };

  return (
    <section
      id="section-voices"
      aria-labelledby="heading-voices"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      {/* Header + Segmented Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h2
            id="heading-voices"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Ses Profilleri
          </h2>
          <p className="mt-0.5 text-xs text-[#8A93A8]">
            Hazır kütüphane, özel ses tasarımı ve kayıtlı kimlikler
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSaveForm((v) => !v)}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#7264F8] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8]"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Ses Profilini Kaydet</span>
        </button>
      </div>

      {/* Inline Save Current Profile Bar */}
      {showSaveForm && (
        <div className="border-b border-[#1E2230] bg-[#0D0F15] px-5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder={`Profil adı (ör. ${selectedVoiceName} - Kurumsal)`}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSaveProfileSubmit();
                }
              }}
              className="h-9 flex-1 rounded-lg border border-[#242938] bg-[#141720] px-3 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveProfileSubmit}
                className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-[#7264F8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#8377FA]"
              >
                Kaydet
              </button>
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-[#2A3042] px-3 text-xs text-[#9BA3B8] hover:text-[#EEF0F6]"
              >
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Mode Tabs */}
      <div className="border-b border-[#1E2230] px-5 pt-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-3">
          {(
            [
              { id: "profiles", label: `Kayıtlı Profiller (${profiles.length})` },
              { id: "prebuilt", label: "Hazır Sesler" },
              { id: "design", label: "Özel Ses Oluştur" },
            ] as Array<{ id: VoiceMode; label: string }>
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onModeChange(tab.id)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] ${
                  active
                    ? "bg-[#7264F8]/20 text-[#D4CEFF]"
                    : "text-[#8A93A8] hover:bg-[#171A23] hover:text-[#EEF0F6]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Content */}
      <div className="p-5">
        {/* TAB 1: Saved Profiles (7 starter presets + user saved) */}
        {mode === "profiles" && (
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {profiles.map((profile) => {
              const isSelected = activeProfileId === profile.id;
              const isEditing = editingProfileId === profile.id;
              const isConfirmDelete = confirmDeleteProfileId === profile.id;
              const isPreviewing = previewingVoiceId === profile.voiceId;

              return (
                <div
                  key={profile.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    isSelected
                      ? "border-[#7264F8] bg-[#7264F8]/10"
                      : "border-[#222736] bg-[#0B0C10] hover:border-[#323A52]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectProfile(profile)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      {isEditing ? (
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleConfirmRename(profile.id);
                              } else if (e.key === "Escape") {
                                setEditingProfileId(null);
                              }
                            }}
                            className="h-7 flex-1 rounded border border-[#7264F8] bg-[#141720] px-2 text-xs text-[#EEF0F6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleConfirmRename(profile.id)}
                            className="h-7 rounded bg-[#7264F8] px-2.5 text-[11px] font-medium text-white"
                          >
                            Tamam
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="truncate text-[13px] font-semibold text-[#EEF0F6]">
                            {profile.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8A93A8]">
                            <span>{profile.voiceDisplayName}</span>
                            {profile.genderLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{profile.genderLabel}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {profile.controls.speed.toFixed(2)}x
                            </span>
                            {profile.voiceType === "prompted" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#B4ACFF]">Özel Ses</span>
                              </>
                            )}
                          </div>
                          {profile.description && (
                            <p className="mt-1 line-clamp-1 text-[11px] text-[#6B7388]">
                              {profile.description}
                            </p>
                          )}
                        </>
                      )}
                    </button>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewVoice(profile.voiceId, profile.name)
                          }
                          disabled={!apiSession?.isActive() || previewingVoiceId !== null}
                          title="Kısa ses önizlemesi üret"
                          className="rounded p-1.5 text-[#8A93A8] transition-colors hover:bg-[#1E2230] hover:text-[#EEF0F6] disabled:opacity-40"
                        >
                          {isPreviewing ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin text-[#9B91FF]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProfileId(profile.id);
                            setEditingName(profile.name);
                          }}
                          title="Yeniden adlandır"
                          className="rounded p-1.5 text-[#8A93A8] transition-colors hover:bg-[#1E2230] hover:text-[#EEF0F6]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProfile(profile.id)}
                          title="Çoğalt"
                          className="rounded p-1.5 text-[#8A93A8] transition-colors hover:bg-[#1E2230] hover:text-[#EEF0F6]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteProfileId(
                              isConfirmDelete ? null : profile.id
                            )
                          }
                          title="Sil"
                          className="rounded p-1.5 text-[#8A93A8] transition-colors hover:bg-[#1E2230] hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isConfirmDelete && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#1E2230] pt-2 text-[11px]">
                      <span className="text-[#F87171]">
                        Bu profil silinsin mi?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProfile(profile.id);
                            setConfirmDeleteProfileId(null);
                          }}
                          className="rounded bg-[#DC2626] px-2.5 py-1 font-medium text-white hover:bg-[#EF4444]"
                        >
                          Sil
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProfileId(null)}
                          className="rounded border border-[#2A3042] px-2 py-1 text-[#A2AABD]"
                        >
                          İptal
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: Prebuilt & Stored Gemini Voice Library */}
        {mode === "prebuilt" && (
          <div className="space-y-3">
            {/* Search & filters */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#666E83]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ses adı veya açıklama ara…"
                  className="h-8 w-full rounded-lg border border-[#242938] bg-[#0B0C10] pr-3 pl-8 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
                />
              </div>
              <select
                aria-label="Cinsiyet filtresi"
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#242938] bg-[#0B0C10] px-2 text-xs text-[#CDD3E2] focus:border-[#7264F8] focus:outline-none"
              >
                <option value="all">Tüm cinsiyetler</option>
                <option value="female">Kadın</option>
                <option value="male">Erkek</option>
                <option value="neutral">Nötr</option>
              </select>
              <select
                aria-label="Ses perdesi filtresi"
                value={pitchFilter}
                onChange={(e) => setPitchFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#242938] bg-[#0B0C10] px-2 text-xs text-[#CDD3E2] focus:border-[#7264F8] focus:outline-none"
              >
                <option value="all">Tüm tonlar</option>
                <option value="low">Pes</option>
                <option value="medium">Orta</option>
                <option value="high">Tiz</option>
              </select>
              <button
                type="button"
                onClick={onRefreshCatalog}
                disabled={!apiSession?.isActive() || catalogLoading}
                title="Ses kütüphanesini yenile"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#242938] bg-[#0B0C10] text-[#9BA3B8] transition-colors hover:border-[#3A435C] hover:text-[#EEF0F6] disabled:opacity-40"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${catalogLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {catalogError && (
              <div className="rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2.5 text-xs text-[#FCA5A5]">
                {catalogError}
              </div>
            )}

            {catalogLoading && catalogVoices.length === 0 ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-lg border border-[#1E2230] bg-[#0B0C10]"
                  />
                ))}
              </div>
            ) : filteredVoices.length === 0 ? (
              <div className="rounded-lg border border-[#1E2230] bg-[#0B0C10] px-4 py-8 text-center text-xs text-[#8A93A8]">
                Arama ölçütlerine uygun ses bulunamadı.
              </div>
            ) : (
              <div className="max-h-[370px] space-y-2 overflow-y-auto pr-1">
                {filteredVoices.map((voice) => {
                  const selected = selectedVoiceId === voice.id;
                  const isSamplePlaying = playingSampleId === voice.id;
                  const isPreviewing = previewingVoiceId === voice.id;
                  const isCustom = voice.type === "prompted";

                  return (
                    <div
                      key={voice.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        selected
                          ? "border-[#7264F8] bg-[#7264F8]/10"
                          : "border-[#222736] bg-[#0B0C10] hover:border-[#323A52]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectVoice({
                              id: voice.id,
                              displayName: voice.displayName,
                              type: voice.type,
                              description: voice.description,
                              genderLabel: translateGenderLabel(voice.gender),
                            })
                          }
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[13px] font-semibold text-[#EEF0F6]">
                            {voice.displayName}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8A93A8]">
                            <span>{translateGenderLabel(voice.gender)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{translatePitchLabel(voice.pitch)}</span>
                            {voice.languageCode
                              .toLowerCase()
                              .startsWith("tr") && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#9B91FF]">Türkçe</span>
                              </>
                            )}
                            {isCustom && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#B4ACFF]">
                                  Özel Tasarım
                                </span>
                              </>
                            )}
                          </div>
                          {voice.description && (
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#70788D]">
                              {voice.description}
                            </p>
                          )}
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          {voice.sampleAudio?.data ? (
                            <button
                              type="button"
                              onClick={() =>
                                playBase64Sample(
                                  voice.id,
                                  voice.sampleAudio!.data,
                                  voice.sampleAudio!.mimeType
                                )
                              }
                              title="Hazır ses örneğini oynat"
                              className="inline-flex h-7 items-center gap-1 rounded border border-[#2A3042] bg-[#171A23] px-2 text-[11px] text-[#CDD3E2] hover:border-[#7264F8]"
                            >
                              {isSamplePlaying ? (
                                <Square
                                  className="h-3 w-3 fill-current"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Play className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Örnek</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onPreviewVoice(voice.id, voice.displayName)
                              }
                              disabled={!apiSession?.isActive() || previewingVoiceId !== null}
                              title="Türkçe önizleme üret"
                              className="inline-flex h-7 items-center gap-1 rounded border border-[#2A3042] bg-[#171A23] px-2 text-[11px] text-[#CDD3E2] hover:border-[#7264F8] disabled:opacity-40"
                            >
                              {isPreviewing ? (
                                <Loader2
                                  className="h-3 w-3 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Play className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Dinle</span>
                            </button>
                          )}

                          {isCustom && voice.id.startsWith("voice_") && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteCustomId(
                                  confirmDeleteCustomId === voice.id
                                    ? null
                                    : voice.id
                                )
                              }
                              title="Özel sesi API üzerinden sil"
                              className="rounded p-1.5 text-[#70788D] hover:bg-[#1E2230] hover:text-[#F87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      {confirmDeleteCustomId === voice.id && (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#1E2230] pt-2 text-[11px]">
                          <span className="text-[#F87171]">
                            Bu özel ses API hesabından kalıcı olarak silinsin mi?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!apiSession?.isActive() || deletingCustomId === voice.id}
                              onClick={() => handleDeleteCustom(voice.id)}
                              className="rounded bg-[#DC2626] px-2.5 py-1 font-medium text-white disabled:opacity-50"
                            >
                              {deletingCustomId === voice.id
                                ? "Siliniyor…"
                                : "Kalıcı Sil"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCustomId(null)}
                              className="rounded border border-[#2A3042] px-2 py-1 text-[#A2AABD]"
                            >
                              İptal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Custom Voice Design (Gemini Voice Design API) */}
        {mode === "design" && (
          <form onSubmit={handleDesignSubmit} className="space-y-4">
            <p className="text-[11px] leading-relaxed text-[#8A93A8]">
              Kalıcı ses özellikleri (yaş, cinsiyet, tını ve aksan) burada tasarlanarak yeniden kullanılabilir bir ses kimliği (<span className="font-mono text-[#A2AABD]">voice_…</span>) olarak kaydedilir.
            </p>

            {/* Name */}
            <div>
              <label
                htmlFor="design-voice-name"
                className="mb-1.5 block text-xs font-medium text-[#CDD3E2]"
              >
                Özel Ses Adı
              </label>
              <input
                id="design-voice-name"
                type="text"
                value={designName}
                onChange={(e) => setDesignName(e.target.value)}
                placeholder="Örn. Anadolu Belgesel Sesi"
                maxLength={80}
                className="h-9 w-full rounded-lg border border-[#242938] bg-[#0B0C10] px-3 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
              />
            </div>

            {/* Gender */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#CDD3E2]">
                Cinsiyet
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "female", label: "Kadın" },
                    { id: "male", label: "Erkek" },
                  ] as Array<{ id: DesignGender; label: string }>
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setDesignGender(g.id)}
                    className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                      designGender === g.id
                        ? "border-[#7264F8] bg-[#7264F8]/18 text-[#EEF0F6]"
                        : "border-[#222736] bg-[#0B0C10] text-[#9BA3B8] hover:text-[#EEF0F6]"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Apparent vocal age (only permitted adult age groups enabled) */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#CDD3E2]">
                Algılanan Ses Yaşı
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {DESIGN_AGE_GROUPS.map((age) => {
                  const selected = designAge === age.id;
                  return (
                    <button
                      key={age.id}
                      type="button"
                      disabled={!age.enabled}
                      title={age.reason || age.label}
                      onClick={() => {
                        if (age.enabled) setDesignAge(age.id);
                      }}
                      className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                        !age.enabled
                          ? "cursor-not-allowed border-[#1B1F2C] bg-[#0D0F14] text-[#4E5568]"
                          : selected
                            ? "border-[#7264F8] bg-[#7264F8]/18 text-[#EEF0F6]"
                            : "border-[#222736] bg-[#0B0C10] text-[#9BA3B8] hover:text-[#EEF0F6]"
                      }`}
                    >
                      <span className="block truncate">{age.label}</span>
                      {!age.enabled && (
                        <span className="block text-[10px] font-normal text-[#565E73]">
                          Desteklenmiyor
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] text-[#6B7388]">
                Model ve güvenlik politikaları gereği 18 yaş altı (Çocuk ve Ergen) ses tasarımı devre dışıdır.
              </p>
            </div>

            {/* Voice characteristics */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#CDD3E2]">
                  Ses Özellikleri
                </span>
                <span className="text-[11px] text-[#70788D] tabular-nums">
                  {designTraits.length}/5 seçili
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VOICE_TRAITS.map((trait) => {
                  const selected = designTraits.includes(trait);
                  return (
                    <button
                      key={trait}
                      type="button"
                      onClick={() => toggleTrait(trait)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? "border-[#7264F8] bg-[#7264F8]/20 text-[#E2DEFF]"
                          : "border-[#222736] bg-[#0B0C10] text-[#9BA3B8] hover:text-[#EEF0F6]"
                      }`}
                    >
                      {trait}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent */}
            <div>
              <label
                htmlFor="design-accent"
                className="mb-1.5 block text-xs font-medium text-[#CDD3E2]"
              >
                Aksan
              </label>
              <select
                id="design-accent"
                value={designAccent}
                onChange={(e) => setDesignAccent(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#242938] bg-[#0B0C10] px-3 text-xs text-[#EEF0F6] focus:border-[#7264F8] focus:outline-none"
              >
                {ACCENT_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            {/* Free-text custom voice description */}
            <div>
              <label
                htmlFor="design-description"
                className="mb-1.5 block text-xs font-medium text-[#CDD3E2]"
              >
                Özel Ses Tanımı (İsteğe Bağlı)
              </label>
              <textarea
                id="design-description"
                rows={2}
                value={designDescription}
                onChange={(e) => setDesignDescription(e.target.value)}
                maxLength={600}
                placeholder="Örn. Radyo spikeri tınısında, net ünsüz telaffuzuna sahip güven veren tok bir ses."
                className="w-full resize-none rounded-lg border border-[#242938] bg-[#0B0C10] px-3 py-2 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!apiSession?.isActive() || isDesigning || !designName.trim()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#7264F8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#8377FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B91FF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDesigning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Yeni Ses Tasarlanıyor…</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Yeni Ses Tasarla</span>
                </>
              )}
            </button>

            {lastDesignedVoice && (
              <div className="rounded-lg border border-[#2D3A58] bg-[#131926] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#EEF0F6]">
                      {lastDesignedVoice.displayName} hazır
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#9BA3B8]">
                      {lastDesignedVoice.id}
                    </div>
                  </div>
                  {lastDesignedVoice.sampleAudio?.data && (
                    <button
                      type="button"
                      onClick={() =>
                        playBase64Sample(
                          lastDesignedVoice.id,
                          lastDesignedVoice.sampleAudio!.data,
                          lastDesignedVoice.sampleAudio!.mimeType
                        )
                      }
                      className="inline-flex h-7 items-center gap-1 rounded bg-[#7264F8] px-2.5 text-[11px] font-medium text-white"
                    >
                      {playingSampleId === lastDesignedVoice.id ? (
                        <Square
                          className="h-3 w-3 fill-current"
                          aria-hidden="true"
                        />
                      ) : (
                        <Play className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>Örneği Çal</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {customVoices.length > 0 && (
              <div className="border-t border-[#1E2230] pt-3">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#8A93A8]">
                  <Sparkles className="h-3 w-3 text-[#9B91FF]" aria-hidden="true" />
                  <span>Kayıtlı özel sesleriniz ({customVoices.length})</span>
                </div>
                <div className="space-y-1.5">
                  {customVoices.slice(0, 4).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() =>
                        onSelectVoice({
                          id: v.id,
                          displayName: v.displayName,
                          type: v.type,
                          description: v.description,
                          genderLabel: translateGenderLabel(v.gender),
                        })
                      }
                      className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                        selectedVoiceId === v.id
                          ? "border-[#7264F8] bg-[#7264F8]/15 text-[#EEF0F6]"
                          : "border-[#1E2230] bg-[#0B0C10] text-[#9BA3B8] hover:text-[#EEF0F6]"
                      }`}
                    >
                      <span className="truncate font-medium">
                        {v.displayName}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[10px] text-[#6B7388]">
                        {v.id}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
