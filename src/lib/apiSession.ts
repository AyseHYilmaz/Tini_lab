/** A user's API key exists only in browser memory for the open session. */
export interface ApiSession {
  request: (path: string, init?: RequestInit) => Promise<Response>;
  close: () => void;
  isActive: () => boolean;
}
export function isValidApiKey(value: string): boolean {
  return /^[A-Za-z0-9_-]{16,256}$/.test(value.trim());
}

type Raw = Record<string, any>;
const json = (body: unknown,status = 200) => new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const str = (v: unknown) => typeof v==="string" ? v : Array.isArray(v) ? v.filter(x=>typeof x==="string").join(", ") : "";
function audio(raw?: Raw) {
  return raw && typeof raw.data==="string" && raw.data ? {data:raw.data,mimeType:str(raw.mime_type || raw.mimeType) || "audio/wav"} : null;
}
function voice(raw: Raw) {
  const id = str(raw.id);
  return {id,displayName:str(raw.display_name || raw.displayName)||id,description:str(raw.description),gender:str(raw.gender),pitch:str(raw.pitch),accent:str(raw.accent),context:str(raw.context),persona:str(raw.persona),languageCode:str(raw.language_code || raw.languageCode),type:str(raw.type)||"prebuilt",expireTime:str(raw.expire_time || raw.expireTime)||undefined,sampleAudio:audio(raw.sample_audio || raw.sampleAudio)};
}
const badResponse = () => json({code:"INVALID_RESPONSE",message:"Google ses servisinden geçerli bir yanıt alınamadı."},502);
async function readable(response: Response): Promise<Response> {
  // Worker platform errors (e.g. daily Free quota) can be HTML instead of JSON.
  if (!response.ok && !(response.headers.get("content-type") || "").includes("application/json")) {
    return json({code:"SERVICE_LIMIT",message:response.status===429?"Tını Lab ücretsiz barındırma sınırına ulaştı veya istek sınırlandı. Daha sonra yeniden deneyin.":"Tını Lab sunucusu şu anda isteği tamamlayamıyor."},response.status);
  }
  return response;
}
export function createApiSession(value: string): ApiSession {
  let key = value.trim();
  if (!isValidApiKey(key)) throw new Error("Geçerli bir Gemini API anahtarı girin.");
  const controller = new AbortController();
  const open = () => Boolean(key) && !controller.signal.aborted;
  const send = async (path: string,init: RequestInit={}): Promise<Response> => {
    if (!open()) throw new Error("API oturumu kapatıldı.");
    if (typeof window!=="undefined" && window.location.protocol!=="https:" && !["localhost","127.0.0.1","[::1]"].includes(window.location.hostname)) throw new Error("API bağlantısı için HTTPS gereklidir.");
    const headers=new Headers(init.headers);
    headers.set("X-Tini-Api-Key",key);
    return readable(await fetch(path,{...init,headers,signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error"}));
  };
  return {
    isActive: open,
    request: async (path,init={}) => {
      if (!/^\/api\/(voices(?:\/design|\/voice_[A-Za-z0-9_-]{1,122})?|tts\/generate)$/.test(path)) throw new Error("Geçersiz Tını Lab API adresi.");
      if (path==="/api/voices") {
        // Independent requests, no automatic retries. Parse large provider responses on the client.
        const outcomes = await Promise.allSettled(["custom","turkish","studio"].map(scope=>send("/api/voices?scope="+scope,init)));
        if (!open()) throw new Error("API oturumu kapatıldı.");
        const voices = new Map<string,ReturnType<typeof voice>>();
        let success=0, failure: Response|undefined;
        for (const outcome of outcomes) {
          if (outcome.status!=="fulfilled") continue;
          const response=outcome.value;
          if (!response.ok) { failure ??= response; continue; }
          const raw=await response.json().catch(()=>null) as Raw|null;
          if (!raw || !Array.isArray(raw.voices)) continue;
          success++;
          for (const value of raw.voices) {
            if (!value || typeof value!=="object") continue;
            const v=voice(value);
            if (v.id && !voices.has(v.id.toLowerCase())) voices.set(v.id.toLowerCase(),v);
          }
        }
        return success ? json({voices:[...voices.values()],nextPageToken:null}) : failure || badResponse();
      }
      const response = await send(path,init);
      if (!response.ok || response.headers.get("X-Tini-Response-Format")!=="gemini-rest") return response;
      try {
        const raw = await response.json() as Raw;
        if (path==="/api/voices/design") {
          const dto=voice(raw.voice || raw);
          return dto.id ? json({voice:dto},201) : badResponse();
        }
        if (path==="/api/tts/generate") {
          let clip=audio(raw.output_audio);
          if (!clip && Array.isArray(raw.steps)) {
            for (const step of [...raw.steps].reverse()) {
              if (step?.type!=="model_output" || !Array.isArray(step.content)) continue;
              for (const part of step.content) {
                if (part?.type==="audio") { clip=audio(part); if (clip) break; }
              }
              if (clip) break;
            }
          }
          return clip ? json({audioBase64:clip.data,mimeType:clip.mimeType}) : json({code:"EMPTY_AUDIO",message:"Google ses verisi döndürmedi. Model erişimini ve metni kontrol edin."},502);
        }
        return badResponse();
      } catch { return badResponse(); }
    },
    close: () => { key=""; controller.abort(); },
  };
}
