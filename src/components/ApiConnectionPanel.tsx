import { useState } from "react";
import { KeyRound, ExternalLink, LockKeyhole, Unplug, Loader2 } from "lucide-react";
import { isValidApiKey } from "../lib/apiSession";

interface Props {
  connected: boolean;
  loading: boolean;
  error: string | null;
  onConnect: (key: string) => void;
  onDisconnect: () => void;
}

export function ApiConnectionPanel({ connected, loading, error, onConnect, onDisconnect }: Props) {
  const [draft, setDraft] = useState("");
  return (
    <section aria-labelledby="api-heading" className="rounded-xl border border-[#242938] bg-[#111319] px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4 lg:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#7264F8]/15 text-[#B6AEFF]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="api-heading" className="text-sm font-semibold text-[#EEF0F6]">Gemini API bağlantısı</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9BA3B8]">
              Kendi API anahtarınızla üretim yapın. Kullanım kotası ve varsa ücretler Google hesabınıza aittir.
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8A93A8]">
              <LockKeyhole className="h-3 w-3" aria-hidden="true" /> Anahtar tarayıcı oturumunda tutulur; HTTPS üzerinden Tını Lab sunucusu aracılığıyla Google’a iletilir. Uygulama anahtarı kaydetmez.
            </p>
          </div>
        </div>
        {connected ? (
          <div className="flex flex-wrap items-center gap-3">
            <span role="status" className={`inline-flex items-center gap-1.5 text-xs font-medium ${error ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}`}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className={`h-2 w-2 rounded-full ${error ? 'bg-[#FCA5A5]' : 'bg-[#86EFAC]'}`} />}
              {loading ? "Ses kütüphanesi yükleniyor" : error ? "Bağlantıyı kontrol edin" : "Anahtar oturuma eklendi"}
            </span>
            <button type="button" onClick={onDisconnect} className="inline-flex items-center gap-1.5 rounded-lg border border-[#363D51] bg-[#171A23] px-3 py-2 text-xs font-medium text-[#CDD3E2] hover:border-[#7264F8]">
              <Unplug className="h-3.5 w-3.5" aria-hidden="true" /> Bağlantıyı kes
            </button>
          </div>
        ) : (
          <form autoComplete="off" className="flex w-full flex-wrap items-center gap-2 sm:w-auto" onSubmit={(event) => {
            event.preventDefault();
            if (!isValidApiKey(draft)) return;
            onConnect(draft.trim());
            setDraft("");
          }}>
            <input aria-label="Gemini API anahtarı" type="password" autoComplete="off" spellCheck={false} maxLength={256} placeholder="Kendi Gemini API anahtarınız" value={draft} onChange={(e) => setDraft(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-[#363D51] bg-[#0B0C10] px-3 text-xs text-[#EEF0F6] placeholder:text-[#8A93A8] focus:border-[#7264F8] focus:outline-none sm:w-64" />
            <button type="submit" disabled={!isValidApiKey(draft)} className="rounded-lg bg-[#7264F8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#8377FA] disabled:cursor-not-allowed disabled:opacity-40">Bağlan</button>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#B6AEFF] hover:underline">API anahtarı al <ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
          </form>
        )}
      </div>
      {connected && error && <p role="alert" className="mt-3 text-xs text-[#FCA5A5]">{error}</p>}
      {connected && <p className="mt-2 text-[11px] text-[#8A93A8]">Bağlantıyı kesmek yeni istekleri durdurur; Google'a iletilmiş işlemler tamamlanabilir ve kullanım oluşturabilir.</p>}
    </section>
  );
}
