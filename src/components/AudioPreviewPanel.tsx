import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  X,
} from "lucide-react";
import type { GenerationResultMeta } from "../types/studio";
import { formatDurationPrecise } from "../lib/presets";

interface AudioPreviewPanelProps {
  audioUrl: string | null;
  waveformPeaks: number[];
  actualDurationSec: number;
  activeMeta: GenerationResultMeta | null;
  isGenerating: boolean;
  generationMode: "preview" | "full" | null;
  progressText: string;
  progressRatio: number;
  isEncodingMp3: boolean;
  isReprocessingDsp: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  canGenerate: boolean;
  canRegenerate: boolean;
  onPreview: () => void;
  onGenerate: () => void;
  onRegenerate: () => void;
  onDownloadWav: () => void;
  onDownloadMp3: () => void;
}

export function AudioPreviewPanel({
  audioUrl,
  waveformPeaks,
  actualDurationSec,
  activeMeta,
  isGenerating,
  generationMode,
  progressText,
  progressRatio,
  isEncodingMp3,
  isReprocessingDsp,
  errorMessage,
  onDismissError,
  canGenerate,
  canRegenerate,
  onPreview,
  onGenerate,
  onRegenerate,
  onDownloadWav,
  onDownloadMp3,
}: AudioPreviewPanelProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [elementDuration, setElementDuration] = useState(0);

  const displayDuration =
    elementDuration > 0 && Number.isFinite(elementDuration)
      ? elementDuration
      : actualDurationSec;

  // Reset playback state when audio URL changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setElementDuration(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [audioUrl]);

  // Draw crisp responsive waveform visualization on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = 84;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const peaks =
        waveformPeaks.length > 0
          ? waveformPeaks
          : new Array(96).fill(0.08);
      const count = peaks.length;
      const gap = 2;
      const barWidth = Math.max(2, (width - gap * (count - 1)) / count);
      const playedRatio =
        displayDuration > 0
          ? Math.max(0, Math.min(1, currentTime / displayDuration))
          : 0;
      const midY = height / 2;

      for (let i = 0; i < count; i++) {
        const x = i * (barWidth + gap);
        const barRatio = i / count;
        const amp = audioUrl ? peaks[i] : 0.08;
        const barHeight = Math.max(4, amp * (height - 14));
        const y = midY - barHeight / 2;

        if (!audioUrl) {
          ctx.fillStyle = "#222736";
        } else if (barRatio <= playedRatio) {
          ctx.fillStyle = "#8B7FFF";
        } else if (hoverRatio !== null && barRatio <= hoverRatio) {
          ctx.fillStyle = "#4A4E75";
        } else {
          ctx.fillStyle = "#2D3347";
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      // Playhead cursor
      if (audioUrl && displayDuration > 0) {
        const headX = playedRatio * width;
        ctx.fillStyle = "#EEF0F6";
        ctx.fillRect(Math.max(0, headX - 1), 0, 2, height);
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [audioUrl, currentTime, displayDuration, hoverRatio, waveformPeaks]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (isPlaying) {
      el.pause();
    } else {
      void el.play().catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const seekByClientX = (clientX: number) => {
    const el = audioRef.current;
    const container = containerRef.current;
    if (!el || !container || !audioUrl || displayDuration <= 0) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetTime = ratio * displayDuration;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  return (
    <section
      id="section-preview"
      aria-labelledby="heading-preview"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      {/* Hidden synchronized native audio element */}
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) =>
          setElementDuration(e.currentTarget.duration || 0)
        }
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h2
            id="heading-preview"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Ses Önizleme
          </h2>
          {activeMeta ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8A93A8]">
              <span>{activeMeta.voiceName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">{activeMeta.model}</span>
              <span aria-hidden="true">·</span>
              <span>{activeMeta.presetLabel}</span>
              {activeMeta.chunkCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeMeta.chunkCount} bölüm birleştirildi</span>
                </>
              )}
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-[#70788D]">
              Ses yalnızca siz düğmeye bastığınızda üretilir; otomatik üretim yapılmaz.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPreview}
            disabled={isGenerating || !canGenerate}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3.5 text-xs font-medium text-[#EEF0F6] transition-colors hover:border-[#7264F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isGenerating && generationMode === "preview" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Sesi Önizle</span>
          </button>

          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating || !canGenerate}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#7264F8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#8377FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B91FF] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isGenerating && generationMode === "full" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Ses Oluştur</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Error message banner */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-[#DC2626]/45 bg-[#DC2626]/10 px-4 py-3 text-xs leading-relaxed text-[#FCA5A5]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Hata mesajını kapat"
              className="rounded p-0.5 text-[#FCA5A5] hover:bg-[#DC2626]/20"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Active generation progress */}
        {isGenerating && (
          <div className="rounded-lg border border-[#7264F8]/35 bg-[#7264F8]/10 px-4 py-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium text-[#D4CEFF]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>{progressText || "Türkçe ses üretiliyor…"}</span>
              </span>
              <span className="font-mono text-[11px] text-[#B4ACFF] tabular-nums">
                %{Math.round(progressRatio * 100)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#1C2030]">
              <div
                className="h-full rounded-full bg-[#7264F8] transition-all duration-300"
                style={{ width: `${Math.max(8, Math.round(progressRatio * 100))}%` }}
              />
            </div>
          </div>
        )}

        {/* Waveform Player Deck */}
        <div className="flex items-center gap-4 rounded-lg border border-[#222736] bg-[#0B0C10] p-4">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!audioUrl}
            aria-label={isPlaying ? "Duraklat" : "Oynat"}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#7264F8] text-white transition-colors hover:bg-[#8377FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B91FF] disabled:cursor-not-allowed disabled:bg-[#222736] disabled:text-[#5E667A]"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div
              ref={containerRef}
              onClick={(e) => seekByClientX(e.clientX)}
              onMouseMove={(e) => {
                if (!audioUrl) return;
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverRatio(
                  Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                );
              }}
              onMouseLeave={() => setHoverRatio(null)}
              role="slider"
              aria-label="Ses konumu"
              aria-valuemin={0}
              aria-valuemax={Math.round(displayDuration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={audioUrl ? 0 : -1}
              onKeyDown={(e) => {
                const el = audioRef.current;
                if (!el || !audioUrl) return;
                if (e.key === "ArrowRight") {
                  el.currentTime = Math.min(displayDuration, el.currentTime + 2);
                } else if (e.key === "ArrowLeft") {
                  el.currentTime = Math.max(0, el.currentTime - 2);
                }
              }}
              className={`h-[84px] w-full select-none ${
                audioUrl ? "cursor-pointer" : "cursor-default"
              }`}
            >
              <canvas ref={canvasRef} className="block h-[84px] w-full" />
            </div>

            <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#8A93A8] tabular-nums">
              <span>{formatDurationPrecise(currentTime)}</span>
              <span className="font-sans text-[11px] text-[#6B7388]">
                {isReprocessingDsp
                  ? "Hız ve perde işleniyor…"
                  : audioUrl
                    ? "Oynatmak veya ileri sarmak için dalga formuna tıklayın"
                    : "Önizleme veya tam seslendirme ürettiğinizde dalga formu burada görünür"}
              </span>
              <span>Gerçek süre: {formatDurationPrecise(displayDuration)}</span>
            </div>
          </div>
        </div>

        {/* Action & Export Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onRegenerate}
            disabled={isGenerating || !canRegenerate}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3.5 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Yeniden Oluştur</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadWav}
              disabled={!audioUrl || isReprocessingDsp}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3.5 text-xs font-medium text-[#EEF0F6] transition-colors hover:border-[#7264F8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>WAV İndir</span>
            </button>

            <button
              type="button"
              onClick={onDownloadMp3}
              disabled={!audioUrl || isEncodingMp3 || isReprocessingDsp}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#7264F8]/60 bg-[#7264F8]/18 px-3.5 text-xs font-semibold text-[#DED9FF] transition-colors hover:bg-[#7264F8]/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isEncodingMp3 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isEncodingMp3 ? "MP3 Hazırlanıyor…" : "MP3 İndir"}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
