import type { ApiSession } from "../lib/apiSession";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AudioControlSettings,
  PerformancePresetId,
  PronunciationEntry,
  TtsModelId,
} from "../types/studio";
import { formatDurationPrecise } from "../lib/presets";
import {
  type DecodedPcm,
  applyPronunciationDictionary,
  base64ToArrayBuffer,
  encodeMonoPcmToMp3,
  encodeMonoPcmToWav,
  mergePcmSegments,
  parseWavToMonoPcm,
  processAudioSpeedPitch,
  splitTurkishTextIntoChunks,
  triggerBlobDownload,
} from "../lib/audioEngine";

type QueueItemStatus = "pending" | "processing" | "done" | "error";
type ExportFormat = "wav" | "mp3";
type TxtSplitMode = "lines" | "blocks";

interface BatchQueueItem {
  id: string;
  label: string;
  text: string;
  status: QueueItemStatus;
  error?: string;
  durationSec?: number;
  chunkProgress?: string;
  wavBlob?: Blob;
  pcm?: DecodedPcm;
}

interface ParsedSpreadsheet {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  rows: string[][];
}

interface BatchQueuePanelProps {
  apiSession: ApiSession | null;
  activeVoiceId: string;
  activeVoiceName: string;
  model: TtsModelId;
  presetId: PerformancePresetId;
  presetLabel: string;
  styleInstruction: string;
  controls: AudioControlSettings;
  dictionary: PronunciationEntry[];
  onSaveToHistory?: (payload: {
    label: string;
    text: string;
    durationSec: number;
    sampleRate: number;
    chunkCount: number;
    wavBlob: Blob;
  }) => Promise<void>;
  onError: (msg: string) => void;
}

const TEXT_COL_HINTS = [
  "metin",
  "script",
  "text",
  "icerik",
  "içerik",
  "senaryo",
  "mesaj",
  "aciklama",
  "açıklama",
  "cumle",
  "cümle",
];

const LABEL_COL_HINTS = [
  "dosya",
  "dosya_adi",
  "dosya adı",
  "ad",
  "isim",
  "baslik",
  "başlık",
  "name",
  "title",
  "filename",
  "id",
  "kod",
];

function sanitizeFilenameSegment(raw: string, fallbackIndex: number): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/\.+$/g, "")
    .slice(0, 64);
  if (!cleaned) return `ses_${String(fallbackIndex).padStart(3, "0")}`;
  return cleaned;
}

function getColumnLabel(index: number): string {
  let label = "";
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

function detectColumnIndex(headers: string[], hints: string[]): number {
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i].trim().toLocaleLowerCase("tr-TR");
    if (hints.some((hint) => h === hint || h.includes(hint))) {
      return i;
    }
  }
  return -1;
}

function csvCell(value: string): string {
  const safe = /^[=+@-]|^[\t\r\n]/.test(value.trimStart()) ? "'" + value : value;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function BatchQueuePanel({
  apiSession,
  activeVoiceId,
  activeVoiceName,
  model,
  presetLabel,
  styleInstruction,
  controls,
  dictionary,
  onSaveToHistory,
  onError,
}: BatchQueuePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRequestedRef = useRef(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [queue, setQueue] = useState<BatchQueueItem[]>([]);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("mp3");
  const [saveToHistory, setSaveToHistory] = useState(false);

  // Import state for spreadsheets & text files
  const [workbookData, setWorkbookData] = useState<XLSX.WorkBook | null>(null);
  const [sheetMeta, setSheetMeta] = useState<ParsedSpreadsheet | null>(null);
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [textColIdx, setTextColIdx] = useState(0);
  const [labelColIdx, setLabelColIdx] = useState<number>(-1);

  const [rawTxtContent, setRawTxtContent] = useState<string | null>(null);
  const [rawTxtFileName, setRawTxtFileName] = useState<string>("");
  const [txtSplitMode, setTxtSplitMode] = useState<TxtSplitMode>("lines");

  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [playingItemId, setPlayingItemId] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);

  // Cleanup any playing audio on unmount
  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        if (previewAudioRef.current.src.startsWith("blob:")) {
          URL.revokeObjectURL(previewAudioRef.current.src);
        }
      }
    };
  }, []);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      if (previewAudioRef.current.src.startsWith("blob:")) {
        URL.revokeObjectURL(previewAudioRef.current.src);
      }
      previewAudioRef.current = null;
    }
    setPlayingItemId(null);
  };

  const counts = useMemo(() => {
    let pending = 0;
    let processing = 0;
    let done = 0;
    let error = 0;
    for (const item of queue) {
      if (item.status === "pending") pending++;
      else if (item.status === "processing") processing++;
      else if (item.status === "done") done++;
      else error++;
    }
    return { total: queue.length, pending, processing, done, error };
  }, [queue]);

  const maxColumns = useMemo(() => {
    if (!sheetMeta) return 0;
    return sheetMeta.rows.reduce((max, r) => Math.max(max, r.length), 0);
  }, [sheetMeta]);

  const columnOptions = useMemo(() => {
    if (!sheetMeta || maxColumns === 0) return [];
    const headerRow = hasHeaderRow ? sheetMeta.rows[0] || [] : [];
    return Array.from({ length: maxColumns }, (_, idx) => {
      const letter = getColumnLabel(idx);
      const title = headerRow[idx]?.trim();
      return {
        index: idx,
        label: title ? `${letter} — ${title}` : `Sütun ${letter}`,
      };
    });
  }, [sheetMeta, maxColumns, hasHeaderRow]);

  const buildItemsFromSheet = (
    rows: string[][],
    tCol: number,
    lCol: number,
    useHeader: boolean
  ): BatchQueueItem[] => {
    const startIdx = useHeader ? 1 : 0;
    const result: BatchQueueItem[] = [];
    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;
      const scriptText = String(row[tCol] ?? "").trim();
      if (!scriptText) continue;
      const rawLabel = lCol >= 0 ? String(row[lCol] ?? "").trim() : "";
      const rowNum = result.length + 1;
      result.push({
        id: `batch-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        label: rawLabel || `satir_${String(rowNum).padStart(3, "0")}`,
        text: scriptText,
        status: "pending",
      });
    }
    return result;
  };

  const buildItemsFromTxt = (
    content: string,
    mode: TxtSplitMode
  ): BatchQueueItem[] => {
    const segments =
      mode === "blocks"
        ? content
            .split(/(?:^\s*---+\s*$|\r?\n\s*\r?\n)/gm)
            .map((s) => s.trim())
            .filter(Boolean)
        : content
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);

    return segments.map((seg, i) => ({
      id: `batch-txt-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      label: `metin_${String(i + 1).padStart(3, "0")}`,
      text: seg,
      status: "pending",
    }));
  };

  const loadSheetIntoMeta = (
    wb: XLSX.WorkBook,
    fileName: string,
    sheetName: string
  ) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    const rows = matrix
      .map((r) =>
        Array.isArray(r) ? r.map((cell) => String(cell ?? "").trim()) : []
      )
      .filter((r) => r.some((c) => c.length > 0));

    if (rows.length === 0) {
      onError("Seçilen sayfada okunabilir veri satırı bulunamadı.");
      return;
    }

    const firstRow = rows[0] || [];
    const detectedText = detectColumnIndex(firstRow, TEXT_COL_HINTS);
    const detectedLabel = detectColumnIndex(firstRow, LABEL_COL_HINTS);
    const looksLikeHeader = detectedText >= 0 || detectedLabel >= 0;

    let finalTextCol = detectedText;
    if (finalTextCol < 0) {
      // Fall back to column with longest average text length
      let bestIdx = 0;
      let bestAvg = -1;
      const sampleRows = rows.slice(looksLikeHeader ? 1 : 0, 12);
      const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
      for (let c = 0; c < colCount; c++) {
        if (c === detectedLabel) continue;
        const avg =
          sampleRows.reduce((sum, r) => sum + String(r[c] ?? "").length, 0) /
          Math.max(1, sampleRows.length);
        if (avg > bestAvg) {
          bestAvg = avg;
          bestIdx = c;
        }
      }
      finalTextCol = bestIdx;
    }

    const finalLabelCol =
      detectedLabel >= 0 && detectedLabel !== finalTextCol ? detectedLabel : -1;

    setSheetMeta({
      fileName,
      sheetNames: wb.SheetNames,
      selectedSheet: sheetName,
      rows,
    });
    setHasHeaderRow(looksLikeHeader);
    setTextColIdx(finalTextCol);
    setLabelColIdx(finalLabelCol);
    setQueue(
      buildItemsFromSheet(rows, finalTextCol, finalLabelCol, looksLikeHeader)
    );
  };

  const handleFileUpload = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) { onError("En fazla 10 MB boyutunda bir dosya yükleyin."); return; }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["xlsx", "xls", "csv", "tsv", "txt"].includes(ext)) {
      onError(
        "Desteklenmeyen dosya biçimi. Lütfen .xlsx, .xls, .csv, .tsv veya .txt dosyası yükleyin."
      );
      return;
    }

    try {
      stopPreviewAudio();
      if (ext === "txt") {
        const text = await file.text();
        setWorkbookData(null);
        setSheetMeta(null);
        setRawTxtContent(text);
        setRawTxtFileName(file.name);
        const items = buildItemsFromTxt(text, txtSplitMode);
        if (items.length === 0) {
          onError("Metin dosyasında seslendirilecek satır bulunamadı.");
          return;
        }
        setQueue(items);
      } else {
        setRawTxtContent(null);
        setRawTxtFileName("");
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        if (!wb.SheetNames.length) {
          onError("Dosyada okunabilir çalışma sayfası bulunamadı.");
          return;
        }
        setWorkbookData(wb);
        loadSheetIntoMeta(wb, file.name, wb.SheetNames[0]);
      }
    } catch {
      onError(
        "Dosya okunurken bir hata oluştu. Lütfen dosyanın bozuk olmadığından emin olup tekrar deneyin."
      );
    }
  };

  const handleSheetChange = (nextSheet: string) => {
    if (!workbookData || !sheetMeta) return;
    loadSheetIntoMeta(workbookData, sheetMeta.fileName, nextSheet);
  };

  const handleMappingChange = (
    nextTextCol: number,
    nextLabelCol: number,
    nextHasHeader: boolean
  ) => {
    setTextColIdx(nextTextCol);
    setLabelColIdx(nextLabelCol);
    setHasHeaderRow(nextHasHeader);
    if (sheetMeta) {
      setQueue(
        buildItemsFromSheet(
          sheetMeta.rows,
          nextTextCol,
          nextLabelCol,
          nextHasHeader
        )
      );
    }
  };

  const handleTxtModeChange = (nextMode: TxtSplitMode) => {
    setTxtSplitMode(nextMode);
    if (rawTxtContent !== null) {
      setQueue(buildItemsFromTxt(rawTxtContent, nextMode));
    }
  };

  const handleDownloadSampleCsv = () => {
    const csv = [
      "dosya_adi,metin",
      'karsilama,"Merhaba, Tını Lab toplu üretim kuyruğuna hoş geldiniz."',
      'urun_tanitimi,"Yeni nesil Türkçe seslendirme çözümümüzle zamandan tasarruf edin."',
      'kapanis,"Sorularınız için destek ekibimizle iletişime geçebilirsiniz. Teşekkür ederiz."',
    ].join("\r\n");
    // UTF-8 BOM so Turkish characters open cleanly in Microsoft Excel
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8",
    });
    triggerBlobDownload(blob, "tr-voice-ornek-sablon.csv");
  };

  const handleAddManualRow = () => {
    const nextIdx = queue.length + 1;
    setQueue((prev) => [
      ...prev,
      {
        id: `batch-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: `metin_${String(nextIdx).padStart(3, "0")}`,
        text: "",
        status: "pending",
      },
    ]);
  };

  const synthesizeSingleScript = async (
    itemId: string,
    rawText: string
  ): Promise<{ pcm: DecodedPcm; wavBlob: Blob; durationSec: number; chunkCount: number }> => {
    if (!apiSession?.isActive()) throw new Error("__CANCELLED__");
    const spokenText = applyPronunciationDictionary(rawText, dictionary);
    const chunks = splitTurkishTextIntoChunks(spokenText, 1400);
    if (chunks.length === 0) {
      throw new Error("Bu satırda seslendirilecek metin bulunmuyor.");
    }

    const segments: DecodedPcm[] = [];
    for (let i = 0; i < chunks.length; i++) {
      if (cancelRequestedRef.current || !apiSession.isActive()) {
        throw new Error("__CANCELLED__");
      }
      if (chunks.length > 1) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === itemId
              ? { ...q, chunkProgress: `Bölüm ${i + 1}/${chunks.length}` }
              : q
          )
        );
      }

      const resp = await apiSession.request("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: chunks[i],
          voiceId: activeVoiceId,
          model,
          style: styleInstruction,
          mode: "full",
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        message?: string;
      };
      if (!apiSession.isActive()) throw new Error("__CANCELLED__");
      if ([401, 403, 429].includes(resp.status)) {
        cancelRequestedRef.current = true;
        throw new Error(data.message || "API anahtarı veya kullanım kotası nedeniyle sıra durduruldu.");
      }
      if (!resp.ok || !data.audioBase64) {
        throw new Error(
          data.message || "Ses üretimi sırasında bir API hatası oluştu."
        );
      }

      const buf = base64ToArrayBuffer(data.audioBase64);
      segments.push(parseWavToMonoPcm(buf, data.mimeType || "audio/wav"));
    }

    const merged = mergePcmSegments(segments, 180);
    const processed = processAudioSpeedPitch(
      merged,
      controls.speed,
      controls.pitchSemitones
    );
    const wavBuf = encodeMonoPcmToWav(processed.samples, processed.sampleRate);
    const wavBlob = new Blob([wavBuf], { type: "audio/wav" });
    const durationSec = processed.samples.length / processed.sampleRate;

    return { pcm: processed, wavBlob, durationSec, chunkCount: chunks.length };
  };

  const runQueue = async (onlyErrors = false) => {
    if (isRunning) return;
    if (!apiSession?.isActive()) { onError("Önce kendi Gemini API anahtarınızı bağlayın."); return; }
    if (!activeVoiceId) {
      onError("Lütfen önce bir ses profili veya hazır ses seçin.");
      return;
    }

    const targets = queue.filter((item) => {
      if (!item.text.trim()) return false;
      return onlyErrors ? item.status === "error" : item.status !== "done";
    });

    if (targets.length === 0) {
      onError(
        onlyErrors
          ? "Tekrar denenecek hatalı satır bulunmuyor."
          : "İşlenecek bekleyen metin satırı bulunmuyor."
      );
      return;
    }

    cancelRequestedRef.current = false;
    setIsRunning(true);

    for (const target of targets) {
      if (cancelRequestedRef.current || !apiSession.isActive()) break;

      setActiveItemId(target.id);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === target.id
            ? { ...q, status: "processing", error: undefined, chunkProgress: undefined }
            : q
        )
      );

      try {
        const res = await synthesizeSingleScript(target.id, target.text);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === target.id
              ? {
                  ...q,
                  status: "done",
                  error: undefined,
                  chunkProgress: undefined,
                  durationSec: res.durationSec,
                  wavBlob: res.wavBlob,
                  pcm: res.pcm,
                }
              : q
          )
        );

        if (saveToHistory && onSaveToHistory) {
          await onSaveToHistory({
            label: target.label,
            text: target.text,
            durationSec: res.durationSec,
            sampleRate: res.pcm.sampleRate,
            chunkCount: res.chunkCount,
            wavBlob: res.wavBlob,
          });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu.";
        if (message === "__CANCELLED__" || !apiSession.isActive()) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === target.id
                ? { ...q, status: "pending", chunkProgress: undefined }
                : q
            )
          );
          break;
        }
        setQueue((prev) =>
          prev.map((q) =>
            q.id === target.id
              ? { ...q, status: "error", error: message, chunkProgress: undefined }
              : q
          )
        );
      }
    }

    setActiveItemId(null);
    setIsRunning(false);
    cancelRequestedRef.current = false;
  };

  const handleStopQueue = () => {
    cancelRequestedRef.current = true;
  };

  const handlePlayItem = (item: BatchQueueItem) => {
    if (!item.wavBlob) return;
    if (playingItemId === item.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const url = URL.createObjectURL(item.wavBlob);
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    setPlayingItemId(item.id);
    audio.onended = () => {
      URL.revokeObjectURL(url);
      setPlayingItemId(null);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      setPlayingItemId(null);
      onError("Kuyruk ses dosyası oynatılamadı.");
    };
    void audio.play().catch(() => setPlayingItemId(null));
  };

  const handleDownloadSingle = (item: BatchQueueItem, index: number) => {
    if (!item.wavBlob || !item.pcm) return;
    const baseName = sanitizeFilenameSegment(item.label, index + 1);
    if (exportFormat === "mp3") {
      try {
        const mp3Blob = encodeMonoPcmToMp3(item.pcm, 128);
        triggerBlobDownload(mp3Blob, `${baseName}.mp3`);
      } catch {
        onError("MP3 dönüştürme sırasında hata oluştu.");
      }
    } else {
      triggerBlobDownload(item.wavBlob, `${baseName}.wav`);
    }
  };

  const handleDownloadZip = async () => {
    const completed = queue.filter(
      (item): item is BatchQueueItem & { wavBlob: Blob; pcm: DecodedPcm } =>
        item.status === "done" && Boolean(item.wavBlob) && Boolean(item.pcm)
    );
    if (completed.length === 0) {
      onError("ZIP arşivi oluşturmak için en az bir tamamlanmış ses kaydı gerekir.");
      return;
    }

    setIsZipping(true);
    setZipProgress(0);

    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();
      const manifestLines: string[] = [
        "dosya_adi,sure_sn,ses_profili,model,stil,metin",
      ];

      for (let i = 0; i < completed.length; i++) {
        const item = completed[i];
        const rawBase = sanitizeFilenameSegment(item.label, i + 1);
        const count = (usedNames.get(rawBase) || 0) + 1;
        usedNames.set(rawBase, count);
        const uniqueBase = count === 1 ? rawBase : `${rawBase}_${count}`;
        const fileName = `${uniqueBase}.${exportFormat}`;

        if (exportFormat === "mp3") {
          const mp3Blob = encodeMonoPcmToMp3(item.pcm, 128);
          zip.file(fileName, mp3Blob);
        } else {
          zip.file(fileName, item.wavBlob);
        }

        manifestLines.push(
          [
            csvCell(fileName),
            (item.durationSec ?? 0).toFixed(2),
            csvCell(activeVoiceName),
            csvCell(model),
            csvCell(presetLabel),
            csvCell(item.text.replace(/\s+/g, " ").trim()),
          ].join(",")
        );

        setZipProgress((i + 1) / (completed.length + 1));
        // Yield briefly so the UI progress bar stays responsive for large MP3 batches
        await new Promise((r) => setTimeout(r, 0));
      }

      zip.file("liste.csv", "\uFEFF" + manifestLines.join("\r\n"));

      const zipBlob = await zip.generateAsync(
        { type: "blob", compression: "STORE" },
        (metadata) => {
          setZipProgress(0.85 + (metadata.percent / 100) * 0.15);
        }
      );

      const stamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(
        zipBlob,
        `tr-voice-toplu-${stamp}-${completed.length}-ses.zip`
      );
    } catch {
      onError(
        "ZIP arşivi paketlenirken bir hata oluştu. Lütfen WAV formatında veya daha az dosyayla tekrar deneyin."
      );
    } finally {
      setIsZipping(false);
      setZipProgress(0);
    }
  };

  const progressRatio =
    counts.total > 0 ? (counts.done + counts.error) / counts.total : 0;

  return (
    <section
      id="section-batch"
      aria-labelledby="heading-batch"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h2
            id="heading-batch"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Toplu Üretim Kuyruğu
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8A93A8]">
            <span>Aktif ses: {activeVoiceName || "Belirlenmedi"}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px]">{model}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px] tabular-nums">
              {controls.speed.toFixed(2)}x / {controls.pitchSemitones > 0 ? "+" : ""}
              {controls.pitchSemitones.toFixed(1)} st
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Örnek CSV İndir</span>
          </button>

          <button
            type="button"
            onClick={handleAddManualRow}
            disabled={isRunning}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Satır Ekle</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFileUpload(file);
          }}
          className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-5 py-6 text-center transition-colors sm:flex-row sm:justify-between sm:text-left ${
            isDragging
              ? "border-[#7264F8] bg-[#7264F8]/12"
              : "border-[#2D3448] bg-[#0B0C10]"
          }`}
        >
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#171A23] text-[#9B91FF]">
              <Upload className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[#EEF0F6]">
                Tablo veya metin dosyası yükleyin
              </p>
              <p className="mt-0.5 text-[11px] text-[#7D859B]">
                Desteklenen biçimler: .xlsx, .xls, .csv, .tsv, .txt — Dosyalar tarayıcıda işlenir; yükleme sonrası üretim otomatik başlamaz.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileUpload(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#242938] px-4 text-xs font-medium text-[#EEF0F6] transition-colors hover:bg-[#31384C] disabled:opacity-40 sm:mt-0"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dosya Seç</span>
          </button>
        </div>

        {/* Spreadsheet Column Mapping Controls */}
        {sheetMeta && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#1E2230] bg-[#0D0F15] p-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {sheetMeta.sheetNames.length > 1 && (
              <div>
                <label
                  htmlFor="batch-sheet-select"
                  className="mb-1 block text-[11px] font-medium text-[#8A93A8]"
                >
                  Çalışma Sayfası
                </label>
                <select
                  id="batch-sheet-select"
                  value={sheetMeta.selectedSheet}
                  disabled={isRunning}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="h-8 w-full rounded-md border border-[#242938] bg-[#141720] px-2 text-xs text-[#EEF0F6] focus:border-[#7264F8] focus:outline-none"
                >
                  {sheetMeta.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="batch-text-col"
                className="mb-1 block text-[11px] font-medium text-[#8A93A8]"
              >
                Metin Sütunu
              </label>
              <select
                id="batch-text-col"
                value={textColIdx}
                disabled={isRunning}
                onChange={(e) =>
                  handleMappingChange(
                    Number(e.target.value),
                    labelColIdx,
                    hasHeaderRow
                  )
                }
                className="h-8 w-full rounded-md border border-[#242938] bg-[#141720] px-2 text-xs text-[#EEF0F6] focus:border-[#7264F8] focus:outline-none"
              >
                {columnOptions.map((col) => (
                  <option key={col.index} value={col.index}>
                    {col.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="batch-label-col"
                className="mb-1 block text-[11px] font-medium text-[#8A93A8]"
              >
                Dosya Adı Sütunu
              </label>
              <select
                id="batch-label-col"
                value={labelColIdx}
                disabled={isRunning}
                onChange={(e) =>
                  handleMappingChange(
                    textColIdx,
                    Number(e.target.value),
                    hasHeaderRow
                  )
                }
                className="h-8 w-full rounded-md border border-[#242938] bg-[#141720] px-2 text-xs text-[#EEF0F6] focus:border-[#7264F8] focus:outline-none"
              >
                <option value={-1}>Otomatik numaralandır</option>
                {columnOptions.map((col) => (
                  <option key={col.index} value={col.index}>
                    {col.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end pb-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CDD3E2]">
                <input
                  type="checkbox"
                  checked={hasHeaderRow}
                  disabled={isRunning}
                  onChange={(e) =>
                    handleMappingChange(textColIdx, labelColIdx, e.target.checked)
                  }
                  className="h-3.5 w-3.5 accent-[#7264F8]"
                />
                <span>İlk satır başlık</span>
              </label>
            </div>
          </div>
        )}

        {/* TXT Splitting Mode */}
        {rawTxtContent !== null && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E2230] bg-[#0D0F15] px-3.5 py-2.5 text-xs">
            <span className="truncate text-[#9BA3B8]">
              Dosya: <strong className="text-[#EEF0F6]">{rawTxtFileName}</strong>
            </span>
            <div className="flex items-center gap-1 rounded-md bg-[#0B0C10] p-0.5">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleTxtModeChange("lines")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  txtSplitMode === "lines"
                    ? "bg-[#7264F8] text-white"
                    : "text-[#8A93A8] hover:text-[#EEF0F6]"
                }`}
              >
                Her satır ayrı metin
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleTxtModeChange("blocks")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  txtSplitMode === "blocks"
                    ? "bg-[#7264F8] text-white"
                    : "text-[#8A93A8] hover:text-[#EEF0F6]"
                }`}
              >
                Boş satır / --- ayırıcı
              </button>
            </div>
          </div>
        )}

        {/* Queue Controls Toolbar */}
        {queue.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E2230] pt-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Archive format segmented control */}
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0C10] p-1">
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={() => setExportFormat("mp3")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    exportFormat === "mp3"
                      ? "bg-[#7264F8] text-white"
                      : "text-[#8A93A8] hover:text-[#EEF0F6]"
                  }`}
                >
                  MP3 (128 kbps)
                </button>
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={() => setExportFormat("wav")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    exportFormat === "wav"
                      ? "bg-[#7264F8] text-white"
                      : "text-[#8A93A8] hover:text-[#EEF0F6]"
                  }`}
                >
                  WAV (PCM)
                </button>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#9BA3B8]">
                <input
                  type="checkbox"
                  checked={saveToHistory}
                  onChange={(e) => setSaveToHistory(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#7264F8]"
                />
                <span>Üretim geçmişine ekle</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {counts.error > 0 && !isRunning && (
                <button
                  type="button"
                  onClick={() => void runQueue(true)}
                  disabled={!apiSession?.isActive()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D97706]/50 bg-[#D97706]/10 px-3 text-xs font-medium text-[#FCD34D] hover:bg-[#D97706]/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hatalıları Tekrar Dene ({counts.error})</span>
                </button>
              )}

              {isRunning ? (
                <button
                  type="button"
                  onClick={handleStopQueue}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DC2626]/60 bg-[#DC2626]/15 px-3.5 text-xs font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/25"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Durdur</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runQueue(false)}
                  disabled={!apiSession?.isActive() || (counts.pending === 0 && counts.error === 0)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#7264F8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#8377FA] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kuyruğu Başlat</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadZip()}
                disabled={counts.done === 0 || isZipping}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#7264F8]/60 bg-[#7264F8]/18 px-3.5 text-xs font-semibold text-[#DED9FF] transition-colors hover:bg-[#7264F8]/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isZipping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isZipping
                    ? `ZIP Hazırlanıyor (%${Math.round(zipProgress * 100)})`
                    : `ZIP Arşivini İndir (${counts.done})`}
                </span>
              </button>

              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  stopPreviewAudio();
                  setQueue([]);
                  setWorkbookData(null);
                  setSheetMeta(null);
                  setRawTxtContent(null);
                }}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#A2AABD] hover:text-[#FCA5A5] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kuyruğu Temizle</span>
              </button>
            </div>
          </div>
        )}

        {/* Overall Progress Bar */}
        {queue.length > 0 && (isRunning || counts.done > 0 || counts.error > 0) && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A93A8]">
              <span className="font-mono tabular-nums">
                {counts.done} tamamlandı · {counts.pending} bekliyor
                {counts.error > 0 ? ` · ${counts.error} hata` : ""} / Toplam{" "}
                {counts.total}
              </span>
              <span className="font-mono tabular-nums">
                %{Math.round(progressRatio * 100)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#1C2030]">
              <div
                className="h-full rounded-full bg-[#7264F8] transition-all duration-300"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Queue Table */}
        {queue.length > 0 ? (
          <div className="max-h-[420px] overflow-auto rounded-lg border border-[#1E2230]">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#1E2230] bg-[#151822] text-[11px] font-medium text-[#7D859B]">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-right">#</th>
                  <th className="w-44 px-3 py-2.5">Dosya Adı</th>
                  <th className="px-3 py-2.5">Metin</th>
                  <th className="w-36 px-3 py-2.5">Durum</th>
                  <th className="w-20 px-3 py-2.5 text-right">Süre</th>
                  <th className="w-28 px-3 py-2.5 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1E2B] bg-[#0B0C10]">
                {queue.map((item, idx) => {
                  const isActiveRow = activeItemId === item.id;
                  const isPlayingRow = playingItemId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className={isActiveRow ? "bg-[#7264F8]/10" : "hover:bg-[#11141E]"}
                    >
                      <td className="px-3 py-2.5 text-right font-mono text-[#6B7388] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          value={item.label}
                          disabled={isRunning}
                          aria-label={`Satır ${idx + 1} dosya adı`}
                          onChange={(e) => {
                            const nextLabel = e.target.value;
                            setQueue((prev) =>
                              prev.map((q) =>
                                q.id === item.id ? { ...q, label: nextLabel } : q
                              )
                            );
                          }}
                          className="h-7 w-full rounded border border-transparent bg-transparent px-1.5 font-mono text-[11px] text-[#CDD3E2] focus:border-[#7264F8] focus:bg-[#141720] focus:outline-none disabled:opacity-70"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          value={item.text}
                          disabled={isRunning}
                          aria-label={`Satır ${idx + 1} metni`}
                          placeholder="Seslendirilecek Türkçe metni yazın…"
                          onChange={(e) => {
                            const nextText = e.target.value;
                            setQueue((prev) =>
                              prev.map((q) =>
                                q.id === item.id
                                  ? {
                                      ...q,
                                      text: nextText,
                                      status:
                                        q.status === "done" || q.status === "error"
                                          ? "pending"
                                          : q.status,
                                      error: undefined,
                                      wavBlob:
                                        q.status === "done" ? undefined : q.wavBlob,
                                      pcm: q.status === "done" ? undefined : q.pcm,
                                    }
                                  : q
                              )
                            );
                          }}
                          className="h-7 w-full rounded border border-transparent bg-transparent px-1.5 text-xs text-[#EEF0F6] focus:border-[#7264F8] focus:bg-[#141720] focus:outline-none disabled:opacity-80"
                        />
                        {item.error && (
                          <p className="mt-1 px-1.5 text-[11px] text-[#FCA5A5]">
                            {item.error}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {item.status === "pending" && (
                          <span className="text-[#8A93A8]">Bekliyor</span>
                        )}
                        {item.status === "processing" && (
                          <span className="inline-flex items-center gap-1.5 text-[#BDB6FF]">
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                            <span>{item.chunkProgress || "İşleniyor…"}</span>
                          </span>
                        )}
                        {item.status === "done" && (
                          <span className="inline-flex items-center gap-1.5 text-[#4ADE80]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tamamlandı</span>
                          </span>
                        )}
                        {item.status === "error" && (
                          <span className="inline-flex items-center gap-1.5 text-[#F87171]">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hata</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#CDD3E2] tabular-nums">
                        {item.durationSec !== undefined
                          ? formatDurationPrecise(item.durationSec)
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!item.wavBlob}
                            onClick={() => handlePlayItem(item)}
                            title={isPlayingRow ? "Durdur" : "Oynat"}
                            className="rounded p-1.5 text-[#A2AABD] hover:bg-[#1E2230] hover:text-white disabled:opacity-30"
                          >
                            {isPlayingRow ? (
                              <Square
                                className="h-3.5 w-3.5 fill-current text-[#9B91FF]"
                                aria-hidden="true"
                              />
                            ) : (
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!item.wavBlob}
                            onClick={() => handleDownloadSingle(item, idx)}
                            title={`${exportFormat.toUpperCase()} indir`}
                            className="rounded p-1.5 text-[#A2AABD] hover:bg-[#1E2230] hover:text-white disabled:opacity-30"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => {
                              if (playingItemId === item.id) stopPreviewAudio();
                              setQueue((prev) =>
                                prev.filter((q) => q.id !== item.id)
                              );
                            }}
                            title="Satırı sil"
                            className="rounded p-1.5 text-[#70788D] hover:bg-[#1E2230] hover:text-[#F87171] disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-2 text-center text-xs text-[#70788D]">
            Birden fazla senaryoyu sırayla seslendirip tek bir ZIP arşivinde indirmek için yukarıdan bir Excel/CSV/TXT dosyası yükleyin veya manuel satır ekleyin.
          </p>
        )}
      </div>
    </section>
  );
}
