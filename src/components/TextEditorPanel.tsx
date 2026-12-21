import { useState } from "react";
import {
  BookOpen,
  ClipboardPaste,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  PronunciationEntry,
  TtsModelId,
} from "../types/studio";
import {
  TTS_MODELS,
  estimateTurkishDurationSec,
  formatDuration,
} from "../lib/presets";
import { splitTurkishTextIntoChunks } from "../lib/audioEngine";

interface TextEditorPanelProps {
  text: string;
  onTextChange: (value: string) => void;
  performanceNote: string;
  onPerformanceNoteChange: (value: string) => void;
  model: TtsModelId;
  onModelChange: (model: TtsModelId) => void;
  speed: number;
  activeVoiceName: string;
  activeVoiceId: string;
  dictionary: PronunciationEntry[];
  onDictionaryChange: (entries: PronunciationEntry[]) => void;
  onError: (msg: string) => void;
}

export function TextEditorPanel({
  text,
  onTextChange,
  performanceNote,
  onPerformanceNoteChange,
  model,
  onModelChange,
  speed,
  activeVoiceName,
  activeVoiceId,
  dictionary,
  onDictionaryChange,
  onError,
}: TextEditorPanelProps) {
  const [showDict, setShowDict] = useState(false);
  const [newTerm, setNewTerm] = useState("");
  const [newPronunciation, setNewPronunciation] = useState("");

  const charCount = text.length;
  const wordCount = text.trim()
    ? text.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const estSeconds = estimateTurkishDurationSec(text, speed);
  const chunkCount = splitTurkishTextIntoChunks(text, 1400).length;
  const activeDictCount = dictionary.filter(
    (d) => d.enabled && d.term.trim() && d.pronunciation.trim()
  ).length;

  const handlePaste = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) {
        onTextChange(text ? `${text}\n${clipText}` : clipText);
      }
    } catch {
      onError(
        "Pano erişimine izin verilmedi. Lütfen Ctrl+V / Cmd+V kullanarak metni doğrudan yapıştırın."
      );
    }
  };

  const handleAddDictEntry = () => {
    const term = newTerm.trim();
    const pron = newPronunciation.trim();
    if (!term || !pron) return;
    const entry: PronunciationEntry = {
      id: `dict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      term,
      pronunciation: pron,
      enabled: true,
    };
    onDictionaryChange([entry, ...dictionary]);
    setNewTerm("");
    setNewPronunciation("");
  };

  const handleToggleDict = (id: string) => {
    onDictionaryChange(
      dictionary.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d))
    );
  };

  const handleDeleteDict = (id: string) => {
    onDictionaryChange(dictionary.filter((d) => d.id !== id));
  };

  return (
    <section
      id="section-editor"
      aria-labelledby="heading-editor"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h1
            id="heading-editor"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Metin Editörü
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8A93A8]">
            <span>Seçili ses: {activeVoiceName || "Belirlenmedi"}</span>
            {activeVoiceId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-[#70788D]">
                  {activeVoiceId}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePaste}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8]"
          >
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Yapıştır</span>
          </button>
          <button
            type="button"
            onClick={() => onTextChange("")}
            disabled={!text}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#3A435C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Temizle</span>
          </button>
        </div>
      </div>

      {/* Model selection segmented bar */}
      <div className="border-b border-[#1E2230] px-5 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs font-medium text-[#A2AABD]">
            Ses üretim modeli
          </span>
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0B0C10] p-1">
            {TTS_MODELS.map((opt) => {
              const selected = model === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onModelChange(opt.id)}
                  title={opt.description}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-mono text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] ${
                    selected
                      ? "bg-[#7264F8] text-white"
                      : "text-[#8A93A8] hover:text-[#EEF0F6]"
                  }`}
                >
                  {opt.label}
                  <span
                    className={`ml-1.5 font-sans text-[10px] ${
                      selected ? "text-white/80" : "text-[#626A7E]"
                    }`}
                  >
                    ({opt.badge})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Turkish multiline editor */}
      <div className="p-5">
        <label htmlFor="turkish-transcript" className="sr-only">
          Seslendirilecek Türkçe metin
        </label>
        <textarea
          id="turkish-transcript"
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          spellCheck={true}
          lang="tr"
          rows={9}
          placeholder="Seslendirilecek Türkçe metni buraya yazın veya yapıştırın. Türkçe karakterler (ç, ğ, ı, İ, ö, ş, ü) ve noktalama işaretleri birebir korunur; metniniz yeniden yazılmaz veya özetlenmez."
          className="w-full resize-y rounded-lg border border-[#242938] bg-[#0B0C10] px-4 py-3.5 text-[15px] leading-relaxed text-[#EEF0F6] placeholder-[#5B6377] transition-colors focus:border-[#7264F8] focus:outline-none focus:ring-1 focus:ring-[#7264F8]"
        />

        {/* Quiet unboxed metrics bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8A93A8]">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>{charCount.toLocaleString("tr-TR")} karakter</span>
            <span aria-hidden="true" className="text-[#3C4357]">
              ·
            </span>
            <span>{wordCount.toLocaleString("tr-TR")} kelime</span>
            <span aria-hidden="true" className="text-[#3C4357]">
              ·
            </span>
            <span>Tahmini süre: {formatDuration(estSeconds)}</span>
            {chunkCount > 1 && (
              <>
                <span aria-hidden="true" className="text-[#3C4357]">
                  ·
                </span>
                <span className="font-sans text-[#B4ACFF]">
                  {chunkCount} cümle bölümünde birleştirilecek
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowDict((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] ${
              showDict || activeDictCount > 0
                ? "bg-[#7264F8]/15 text-[#BDB6FF]"
                : "text-[#8A93A8] hover:text-[#EEF0F6]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Telaffuz Sözlüğü
              {activeDictCount > 0 ? ` (${activeDictCount})` : ""}
            </span>
          </button>
        </div>

        {/* Optional Custom Pronunciation Dictionary */}
        {showDict && (
          <div className="mt-4 rounded-lg border border-[#242938] bg-[#0D0F15] p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold text-[#EEF0F6]">
                İsteğe Bağlı Özel Telaffuz Sözlüğü
              </h2>
              <span className="text-[11px] text-[#788096]">
                Orijinal metniniz değişmez; yalnızca üretim sırasında okunuş uygulanır.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="Kelime / kısaltma (ör. SaaS)"
                className="h-9 rounded-lg border border-[#242938] bg-[#141720] px-3 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
              />
              <input
                type="text"
                value={newPronunciation}
                onChange={(e) => setNewPronunciation(e.target.value)}
                placeholder="Okunuşu (ör. Sas)"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddDictEntry();
                  }
                }}
                className="h-9 rounded-lg border border-[#242938] bg-[#141720] px-3 text-xs text-[#EEF0F6] placeholder-[#5B6377] focus:border-[#7264F8] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddDictEntry}
                disabled={!newTerm.trim() || !newPronunciation.trim()}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#242938] px-3.5 text-xs font-medium text-[#EEF0F6] transition-colors hover:bg-[#31384C] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ekle</span>
              </button>
            </div>

            {dictionary.length > 0 ? (
              <ul className="mt-3 divide-y divide-[#1D2230]">
                {dictionary.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={entry.enabled}
                        onChange={() => handleToggleDict(entry.id)}
                        className="h-3.5 w-3.5 rounded border-[#3A435C] bg-[#141720] accent-[#7264F8]"
                      />
                      <span
                        className={`truncate ${
                          entry.enabled
                            ? "text-[#EEF0F6]"
                            : "text-[#626A7E] line-through"
                        }`}
                      >
                        <strong className="font-medium">{entry.term}</strong>
                        <span className="mx-2 text-[#626A7E]">→</span>
                        <span className="text-[#BDB6FF]">
                          {entry.pronunciation}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteDict(entry.id)}
                      aria-label={`${entry.term} kuralını sil`}
                      className="rounded p-1 text-[#70788D] transition-colors hover:bg-[#1E2230] hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-[#6B7388]">
                Henüz telaffuz kuralı eklenmedi. Marka adları, teknik terimler veya kısaltmalar için ekleyebilirsiniz.
              </p>
            )}
          </div>
        )}

        {/* Separate Performance Instruction Field */}
        <div className="mt-5 border-t border-[#1E2230] pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label
              htmlFor="performance-instruction"
              className="text-xs font-semibold text-[#CDD3E2]"
            >
              Performans Talimatı (İsteğe Bağlı)
            </label>
            <span className="text-[11px] text-[#70788D]">
              Okunacak metinden ayrı tutulur; sesin kimliğini değil anlatım tarzını yönlendirir.
            </span>
          </div>
          <textarea
            id="performance-instruction"
            value={performanceNote}
            onChange={(e) => onPerformanceNoteChange(e.target.value)}
            rows={2}
            placeholder="Örnek: Sakin ama kendinden emin bir ritimle, anahtar kavramlarda kısa duraklamalar yaparak oku."
            className="mt-2 w-full resize-none rounded-lg border border-[#242938] bg-[#0B0C10] px-3.5 py-2.5 text-xs leading-relaxed text-[#EEF0F6] placeholder-[#5B6377] transition-colors focus:border-[#7264F8] focus:outline-none focus:ring-1 focus:ring-[#7264F8]"
          />
        </div>
      </div>
    </section>
  );
}
