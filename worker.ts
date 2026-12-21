// A fixed, same-origin relay. No account/project secrets are configured here.
// Only the caller's explicit Gemini API key is forwarded to Google.
type Json = Record<string, unknown>;
type Assets = { fetch(request: Request): Promise<Response> };
type Env = { ASSETS: Assets };
const GOOGLE = "https://generativelanguage.googleapis.com/v1beta/";
const MODELS = new Set(["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);
const DEFAULT_MODEL = "gemini-3.8-flash-tts";
const LIMIT = 32768;
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const error = (status: number, code: string, message: string) => json({code,message}, status);
const str = (s: unknown) => typeof s === "string" ? s.trim() : "";
const invalid = (message: string) => error(400, "VALIDATION_ERROR", message);
const ages: Record<string,string> = {
  young_adult: "young adult (18–29)", adult: "adult (30–44)",
  middle_aged: "middle-aged adult (45–59)", senior: "older adult (60–74)", elderly: "elderly adult (75+)",
};
const traits: Record<string,string> = {
  "Doğal":"natural","Tok":"resonant and full-bodied","Kalın":"low-pitched and thick",
  "İnce":"light and slender","Yumuşak":"soft and gentle","Sıcak":"warm","Parlak":"bright and crisp",
  "Derin":"deep","Otoriter":"authoritative and confident","Samimi":"friendly and approachable",
};
const voiceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const isolation = "Clean isolated studio speech in Standard Turkey Turkish. No background music, no sound effects, no ambient noise, single speaker only.";
const preview = "Merhaba, ben Tını Lab ses önizlemeniz. Doğal, temiz ve akıcı Türkçe telaffuz ile projeniz için profesyonel seslendirme üretmeye hazırım.";

async function readBody(req: Request): Promise<Json | Response> {
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || "")) return error(415,"JSON_REQUIRED","JSON biçiminde bir istek gönderin.");
  if (Number(req.headers.get("content-length") || 0) > LIMIT) return error(413,"BODY_TOO_LARGE","İstek boyutu sınırı aşıldı.");
  if (!req.body) return invalid("İstek gövdesi boş.");
  const reader = req.body.getReader();
  const buffer = new Uint8Array(LIMIT);
  let offset = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      if (offset + value.byteLength > LIMIT) {
        void reader.cancel().catch(() => {});
        return error(413,"BODY_TOO_LARGE","İstek boyutu sınırı aşıldı.");
      }
      buffer.set(value,offset);
      offset += value.byteLength;
    }
    const result = JSON.parse(new TextDecoder().decode(buffer.subarray(0,offset)));
    return result && typeof result === "object" && !Array.isArray(result) ? result : invalid("Geçersiz JSON.");
  } catch {
    return invalid("İstek okunamadı.");
  } finally {
    reader.releaseLock();
  }
}

function upstreamError(status: number): Response {
  if (status===401||status===403) return error(status,"API_ACCESS","API anahtarını veya seçilen modelin erişim iznini Google AI Studio'da kontrol edin.");
  if (status===400) return error(400,"INVALID_ARGUMENT","Google isteği kabul etmedi. API anahtarınızı, ses seçimini, model erişimini ve metni kontrol edin.");
  if (status===404) return error(404,"NOT_FOUND","Seçilen ses veya model bu API anahtarıyla bulunamadı.");
  if (status===429) return error(429,"QUOTA","Google kullanım kotası veya istek sınırı doldu. Hesabınızın kullanım durumunu kontrol edin; otomatik yeniden deneme yapılmaz.");
  if (status===408||status===504) return error(504,"TIMEOUT","Google zamanında yanıt vermedi. İşlem Google'a iletilmiş olabilir.");
  return error(502,"UPSTREAM_ERROR","Google ses servisi şu anda yanıt veremiyor.");
}

export async function handleRequest(request: Request, env: Env, upstream: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname))) return error(403,"HTTPS_REQUIRED","Güvenli HTTPS bağlantısı gereklidir.");
  const origin = request.headers.get("origin");
  if ((origin && origin !== url.origin) || ["cross-site","same-site"].includes(request.headers.get("sec-fetch-site") || "")) return error(403,"ORIGIN_DENIED","Başka sitelerden API erişimi engellendi.");
  const p = url.pathname, method = request.method;
  if (p === "/api/health" && method === "GET") return json({ok:true,keyMode:"user-session",localOnly:false,models:[...MODELS],defaultModel:DEFAULT_MODEL});
  const isList = p === "/api/voices" && method === "GET";
  const isDesign = p === "/api/voices/design" && method === "POST";
  const isTts = p === "/api/tts/generate" && method === "POST";
  const isDelete = /^\/api\/voices\/voice_[A-Za-z0-9_-]{1,122}$/.test(p) && method === "DELETE";
  if (!isList && !isDesign && !isTts && !isDelete) return error(404,"NOT_FOUND","İstenen API işlemi bulunamadı.");
  const key = str(request.headers.get("X-Tini-Api-Key"));
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(key)) return error(401,"MISSING_API_KEY","Kendi Gemini API anahtarınızı bağlantı alanına ekleyin.");
  let remote: URL, payload: Json | undefined;
  if (isList) {
    const scope = url.searchParams.get("scope");
    if (!scope || !["custom","turkish","studio"].includes(scope) || [...url.searchParams.keys()].some(k=>k!=="scope") || url.searchParams.getAll("scope").length!==1) return invalid("Geçersiz ses kataloğu.");
    remote = new URL("voices",GOOGLE);
    remote.searchParams.set("page_size","50");
    remote.searchParams.set("type",scope==="custom"?"prompted":"prebuilt");
    if (scope!=="custom") remote.searchParams.set("language_code",scope==="turkish"?"tr-TR":"en-US");
  } else {
    if (url.search) return invalid("Geçersiz API parametresi.");
    if (isDelete) remote = new URL("voices/"+p.split("/").pop(), GOOGLE);
    else {
      const body = await readBody(request);
      if (body instanceof Response) return body;
      if (isDesign) {
        const name = str(body.displayName).slice(0,80), gender = str(body.gender), age = str(body.ageGroup);
        if (!name || !["female","male"].includes(gender) || !Object.hasOwn(ages,age)) return invalid("Özel ses için ad, kadın/erkek ve 18 yaş üzeri yaş grubu seçin.");
        const chosen = Array.isArray(body.traits) ? body.traits.filter(t=>typeof t==="string" && Object.hasOwn(traits,t)).slice(0,10) as string[] : [];
        const description = str(body.description).slice(0,600);
        const prompt = [
          `A fictional synthetic ${ages[age]} ${gender} Turkish voice speaking Standard Turkey Turkish (tr-TR).`,
          chosen.length ? `Permanent vocal timbre: ${chosen.map(t=>traits[t]).join(", ")}.` : "",
          description ? `Additional vocal characteristics: ${description}.` : "",
          isolation
        ].filter(Boolean).join(" ");
        remote = new URL("voices",GOOGLE);
        payload = {store:true,voice:{type:"prompted",model:DEFAULT_MODEL,display_name:name,gender,language_code:"tr-TR",accent:"Standart Türkiye Türkçesi",description:description || chosen.join(", ") || "Doğal",prompted:{input:prompt}}};
      } else {
        const text = str(body.text) || (body.mode==="preview" ? preview : "");
        const voice = str(body.voiceId);
        const model = str(body.model) || DEFAULT_MODEL;
        if (!text || text.length>3500 || !voiceIdPattern.test(voice) || !MODELS.has(model)) return invalid("Metin (en fazla 3.500 karakter), ses ve desteklenen model seçimini kontrol edin.");
        const style = [str(body.style).replace(/\s+/g," ").slice(0,420),isolation].filter(Boolean).join(". ");
        remote = new URL("interactions",GOOGLE);
        payload = {model,input:[{type:"user_input",content:[{type:"text",text,annotations:[{type:"speech_metadata",style}]}]}],response_format:{type:"audio",mime_type:"audio/wav"},generation_config:{speech_config:[{voice}]},store:false};
      }
    }
  }
  try {
    const result = await upstream(remote.toString(), {
      method, headers:{"x-goog-api-key":key,"accept":"application/json",...(payload?{"content-type":"application/json"}:{})},
      ...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(120_000),
    });
    if (!result.ok) {
      void result.body?.cancel().catch(()=>{});
      return upstreamError(result.status);
    }
    if (isDelete) {
      void result.body?.cancel().catch(()=>{});
      return json({deleted:true,id:p.split("/").pop()});
    }
    // Keep response processing in the browser; never decode large audio on the Free Worker.
    if (!result.body || !result.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      void result.body?.cancel().catch(()=>{});
      return error(502,"INVALID_RESPONSE","Google beklenen yanıtı döndürmedi.");
    }
    return new Response(result.body,{status:isDesign?201:200,headers:{...HEADERS,"X-Tini-Response-Format":"gemini-rest"}});
  } catch (e) {
    return upstreamError(e instanceof Error && (e.name==="TimeoutError"||e.name==="AbortError") ? 504 : 502);
  }
}
export default {fetch(request: Request,env: Env) { return handleRequest(request,env); }};
