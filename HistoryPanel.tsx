import { Download, Play, RotateCcw, Trash2 } from "lucide-react";
import type { StoredHistoryItem } from "../types/studio";
import { formatDurationPrecise } from "../lib/presets";
import { triggerBlobDownload } from "../lib/audioEngine";

interface HistoryPanelProps {
  items: StoredHistoryItem[];
  activeId: string | null;
  onLoadItem: (item: StoredHistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

function formatDateTr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryPanel({
  items,
  activeId,
  onLoadItem,
  onDeleteItem,
  onClearAll,
}: HistoryPanelProps) {
  return (
    <section
      id="section-history"
      aria-labelledby="heading-history"
      className="rounded-xl border border-[#242938] bg-[#111319]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2230] px-5 py-4">
        <div>
          <h2
            id="heading-history"
            className="text-base font-semibold tracking-tight text-[#EEF0F6]"
          >
            Üretim Geçmişi
          </h2>
          <p className="mt-0.5 text-xs text-[#8A93A8]">
            Yerel tarayıcı belleğinde (IndexedDB) saklanan son {items.length} seslendirme
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A3042] bg-[#171A23] px-3 text-xs font-medium text-[#CDD3E2] transition-colors hover:border-[#DC2626]/60 hover:text-[#FCA5A5]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Geçmişi Temizle</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="px-5 py-10 text-center text-xs text-[#7D859B]">
          Henüz kaydedilmiş bir seslendirme bulunmuyor. İlk kaydınızı oluşturduğunuzda burada listelenir.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2230] text-[11px] font-medium text-[#7D859B]">
                <th className="px-5 py-2.5">Metin</th>
                <th className="px-3 py-2.5">Ses / Model</th>
                <th className="px-3 py-2.5">Stil</th>
                <th className="px-3 py-2.5 text-right">Süre</th>
                <th className="px-3 py-2.5 text-right">Tarih</th>
                <th className="px-5 py-2.5 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1E2B]">
              {items.map((item) => {
                const isActive = activeId === item.id;
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors hover:bg-[#151822] ${
                      isActive ? "bg-[#7264F8]/10" : ""
                    }`}
                  >
                    <td className="max-w-[300px] px-5 py-3">
                      <p className="truncate font-medium text-[#EEF0F6]">
                        {item.excerpt}
                      </p>
                      <span className="mt-0.5 block text-[11px] text-[#6B7388]">
                        {item.mode === "preview" ? "Önizleme" : "Tam Seslendirme"}
                        {item.chunkCount > 1
                          ? ` · ${item.chunkCount} bölüm`
                          : ""}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="font-medium text-[#CDD3E2]">
                        {item.voiceName}
                      </div>
                      <div className="font-mono text-[10px] text-[#6B7388]">
                        {item.model}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-[#9BA3B8]">
                      {item.presetLabel}
                    </td>
                    <td className="px-3 py-3 text-right font-mono whitespace-nowrap text-[#CDD3E2] tabular-nums">
                      {formatDurationPrecise(item.durationSec)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap text-[#7D859B] tabular-nums">
                      {formatDateTr(item.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onLoadItem(item)}
                          title="Oynatıcıya yükle"
                          className="rounded p-1.5 text-[#A2AABD] hover:bg-[#242938] hover:text-white"
                        >
                          {isActive ? (
                            <Play className="h-3.5 w-3.5 text-[#9B91FF]" aria-hidden="true" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerBlobDownload(
                              item.wavBlob,
                              `tr-voice-${item.id.slice(-8)}.wav`
                            )
                          }
                          title="WAV indir"
                          className="rounded p-1.5 text-[#A2AABD] hover:bg-[#242938] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          title="Sil"
                          className="rounded p-1.5 text-[#7D859B] hover:bg-[#242938] hover:text-[#F87171]"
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
      )}
    </section>
  );
}
