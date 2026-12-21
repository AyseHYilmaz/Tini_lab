import { RotateCcw } from "lucide-react";
import type {
  AudioControlSettings,
  PerformancePresetId,
} from "../types/studio";
import {
  PERFORMANCE_PRESETS,
  buildStyleInstruction,
} from "../lib/presets";

interface AdvancedSettingsPanelProps {
  presetId: PerformancePresetId;
  onPresetChange: (presetId: PerformancePresetId) => void;
  controls: AudioControlSettings;
  onControlsChange: (next: AudioControlSettings) => void;
  performanceNote: string;
  hasGeneratedAudio: boolean;
  isReprocessingDsp: boolean;
  onReset: () => void;
}

export function AdvancedSettingsPanel({
  presetId,
  onPresetChange,
  controls,
  onControlsChange,
  performanceNote,
  hasGeneratedAudio,
  isReprocessingDsp,
  onReset,
}: AdvancedSettingsPanelProps) {
  const previewStyle = buildStyleInstruction(
    presetId,
    controls,
    performanceNote
  );

  const updateControl = <K extends keyof AudioControlSettings>(
    key: K,
    value: AudioControlSettings[K]
  ) => {
    onControlsChange({ ...controls, [key]: value });
  };

  return (
    <section
      id="section-settings"
      aria-labelledby="heading-settings"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h2
            id="heading-settings"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Gelişmiş Ses Ayarları
          </h2>
          <p className="mt-0.5 text-xs text-[#8A93A8]">
            Anlatım tarzı, gerçek ses işleme ve ifade kontrolleri
          </p>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Ayarları Sıfırla</span>
        </button>
      </div>

      <div className="space-y-6 p-5">
        {/* 10 Narration Performance Presets */}
        <div>
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-[#CDD3E2]">
              Anlatım Stili Şablonu
            </span>
            <span className="text-[11px] text-[#70788D]">
              speech_metadata.style alanına aktarılır
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PERFORMANCE_PRESETS.map((preset) => {
              const selected = presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onPresetChange(preset.id)}
                  title={preset.shortDesc}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] ${
                    selected
                      ? "border-[#7264F8] bg-[#7264F8]/18 text-[#EEF0F6]"
                      : "border-[#222736] bg-[#0B0C10] text-[#9BA3B8] hover:border-[#333B52] hover:text-[#EEF0F6]"
                  }`}
                >
                  <span className="block truncate">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Group A: Exact Local Audio Processing (DSP) */}
        <div className="border-t border-[#1E2230] pt-5">
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#EEF0F6]">
              Kesin Ses İşleme Kontrolleri (Yerel DSP)
            </h3>
            <span className="text-[11px] text-[#9B91FF]">
              SoundTouch WSOLA · Ses kimliği korunur
            </span>
          </div>

          <div className="space-y-4">
            {/* Speed */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="slider-speed" className="text-[#CDD3E2]">
                  Konuşma hızı
                </label>
                <span className="font-mono font-medium text-[#EEF0F6] tabular-nums">
                  {controls.speed.toFixed(2)}x
                </span>
              </div>
              <input
                id="slider-speed"
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={controls.speed}
                onChange={(e) =>
                  updateControl("speed", Number(e.target.value))
                }
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-[#666E83] tabular-nums">
                <span>0.50x</span>
                <span>1.00x</span>
                <span>2.00x</span>
              </div>
            </div>

            {/* Pitch */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="slider-pitch" className="text-[#CDD3E2]">
                  Ses perdesi
                </label>
                <span className="font-mono font-medium text-[#EEF0F6] tabular-nums">
                  {controls.pitchSemitones > 0 ? "+" : ""}
                  {controls.pitchSemitones.toFixed(1)} yarım ton
                </span>
              </div>
              <input
                id="slider-pitch"
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={controls.pitchSemitones}
                onChange={(e) =>
                  updateControl("pitchSemitones", Number(e.target.value))
                }
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-[#666E83] tabular-nums">
                <span>-12</span>
                <span>0</span>
                <span>+12</span>
              </div>
            </div>
          </div>

          {hasGeneratedAudio && (
            <p className="mt-3 text-[11px] text-[#7D859B]">
              {isReprocessingDsp
                ? "Yerel ses işleme uygulanıyor…"
                : "Hız ve perde değişiklikleri mevcut ses kaydına yeni API isteği yapmadan anında uygulanır ve WAV/MP3 dışa aktarıma yansır."}
            </p>
          )}
        </div>

        {/* Group B: AI-Guided Performance Controls */}
        <div className="border-t border-[#1E2230] pt-5">
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#EEF0F6]">
              Yapay Zekâ Destekli Performans Kontrolleri
            </h3>
            <span className="text-[11px] text-[#8A93A8]">
              Sonraki ses üretiminde uygulanır
            </span>
          </div>

          <div className="space-y-4">
            {/* Stability */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="slider-stability" className="text-[#CDD3E2]">
                  Stabilite
                </label>
                <span className="font-mono font-medium text-[#EEF0F6] tabular-nums">
                  %{controls.stability}
                </span>
              </div>
              <input
                id="slider-stability"
                type="range"
                min={0}
                max={100}
                step={5}
                value={controls.stability}
                onChange={(e) =>
                  updateControl("stability", Number(e.target.value))
                }
                className="studio-slider"
              />
              <p className="mt-1 text-[11px] text-[#70788D]">
                Doğrudan sayısal API parametresi değildir; sabit ses kimliği kullanımı ve kontrollü anlatım ifadesiyle eşlenir.
              </p>
            </div>

            {/* Emotional intensity */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="slider-emotion" className="text-[#CDD3E2]">
                  Duygusal yoğunluk
                </label>
                <span className="font-mono font-medium text-[#EEF0F6] tabular-nums">
                  %{controls.emotionalIntensity}
                </span>
              </div>
              <input
                id="slider-emotion"
                type="range"
                min={0}
                max={100}
                step={5}
                value={controls.emotionalIntensity}
                onChange={(e) =>
                  updateControl("emotionalIntensity", Number(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            {/* Emphasis intensity */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="slider-emphasis" className="text-[#CDD3E2]">
                  Vurgu yoğunluğu
                </label>
                <span className="font-mono font-medium text-[#EEF0F6] tabular-nums">
                  %{controls.emphasisIntensity}
                </span>
              </div>
              <input
                id="slider-emphasis"
                type="range"
                min={0}
                max={100}
                step={5}
                value={controls.emphasisIntensity}
                onChange={(e) =>
                  updateControl("emphasisIntensity", Number(e.target.value))
                }
                className="studio-slider"
              />
            </div>
          </div>
        </div>

        {/* Read-only generated style preview */}
        <div className="rounded-lg border border-[#1E2230] bg-[#0B0C10] p-3">
          <div className="mb-1 text-[11px] font-medium text-[#8A93A8]">
            Üretilen stil talimatı (speech_metadata.style)
          </div>
          <p className="font-mono text-[11px] leading-relaxed text-[#9DA7C0]">
            {previewStyle}
          </p>
        </div>
      </div>
    </section>
  );
}
