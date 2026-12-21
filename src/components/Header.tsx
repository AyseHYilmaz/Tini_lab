import type { StudioSection } from "../types/studio";
import { Loader2 } from "lucide-react";

interface HeaderProps {
  activeSection: StudioSection;
  onNavigate: (section: StudioSection) => void;
  onGeneratePrimary: () => void;
  isGenerating: boolean;
  canGenerate: boolean;
}

const NAV_ITEMS: Array<{ id: StudioSection; label: string }> = [
  { id: "editor", label: "Metin Editörü" },
  { id: "voices", label: "Ses Profilleri" },
  { id: "preview", label: "Ses Önizleme" },
  { id: "batch", label: "Toplu Üretim" },
  { id: "history", label: "Üretim Geçmişi" },
];

export function Header({
  activeSection,
  onNavigate,
  onGeneratePrimary,
  isGenerating,
  canGenerate,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#242938] bg-[#0B0C10]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand logo */}
        <button
          type="button"
          onClick={() => onNavigate("editor")}
          aria-label="Tını Lab ana sayfa"
          className="inline-flex shrink-0 items-center rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 ring-1 ring-white/15 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0C10]"
        >
          <img
            src="/assets/aistudio/T_n__Lab_ses_dalgas__logosu_de67aa4d.png"
            alt="Tını Lab"
            className="block h-7 w-auto object-contain"
          />
        </button>

        {/* Zone 2: 5 concise single-line section links */}
        <nav
          aria-label="Stüdyo bölümleri"
          className="hidden items-center gap-6 lg:flex"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-1 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7264F8] ${
                  active
                    ? "text-[#EEF0F6]"
                    : "text-[#8A93A8] hover:text-[#EEF0F6]"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 -bottom-[21px] left-0 h-[2px] bg-[#7264F8]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onGeneratePrimary}
            disabled={isGenerating || !canGenerate}
            className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#7264F8] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#8377FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B91FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0C10] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>Ses Oluştur</span>
          </button>
        </div>
      </div>

      {/* Compact mobile section tabs */}
      <nav
        aria-label="Mobil stüdyo bölümleri"
        className="flex items-center gap-1 overflow-x-auto border-t border-[#1A1E2A] px-3 py-1.5 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-[#7264F8]/20 text-[#C6C0FF]"
                  : "text-[#8A93A8] hover:text-[#EEF0F6]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
