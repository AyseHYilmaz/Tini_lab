import test from "node:test";
import assert from "node:assert/strict";
import {handleRequest} from "../worker";
import {createApiSession} from "../src/lib/apiSession";
import {encodeMonoPcmToWav,parseWavToMonoPcm} from "../src/lib/audioEngine";

const key="FAKE_TEST_API_KEY_1234567890";
const env={ASSETS:{async fetch(){return new Response("static asset");}},GEMINI_API_KEY:"owner_key_must_never_be_used"};
const base="https://tini-lab.example";
const response=(v: unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json"}});
let count=0;
const fixture=Buffer.from(encodeMonoPcmToWav(new Float32Array(2400).map((_,i)=>Math.sin(i/7)*0.1),24000)).toString("base64");
const upstream: typeof fetch=async (url,init)=>{
  count++;
  const target=new URL(String(url));
  assert.equal(target.hostname,"generativelanguage.googleapis.com");
  assert.equal(new Headers(init?.headers).get("x-goog-api-key"),key);
  assert.equal(new Headers(init?.headers).get("cookie"),null);
  assert.equal(init?.redirect,"error");
  assert.equal(init?.cache,"no-store");
  if (target.pathname==="/v1beta/interactions") {
    const b=JSON.parse(String(init?.body));
    assert.equal(b.input[0].type,"user_input");
    assert.equal(b.input[0].content[0].text,"Merhaba Türkiye!");
    assert.equal(b.input[0].content[0].annotations[0].type,"speech_metadata");
    assert.equal(b.generation_config.speech_config[0].voice,"Kore");
    assert.equal(b.store,false);
    return response({steps:[{type:"model_output",content:[{type:"audio",data:fixture,mime_type:"audio/wav"}]}]});
  }
  if (target.pathname==="/v1beta/voices" && init?.method==="POST") {
    const b=JSON.parse(String(init.body));
    assert.equal(b.store,true);
    assert.equal(b.voice.type,"prompted");
    assert.match(b.voice.prompted.input,/18–29/);
    return response({id:"voice_test",display_name:"Deneme",type:"prompted",sample_audio:{data:fixture,mime_type:"audio/wav"}},201);
  }
  if (target.pathname==="/v1beta/voices/voice_test" && init?.method==="DELETE") return new Response(null,{status:204});
  assert.equal(target.pathname,"/v1beta/voices");
  const custom=target.searchParams.get("type")==="prompted";
  return response({voices:custom?[{id:"voice_test",display_name:"Deneme",type:"prompted"}]:[{id:"Kore",display_name:"Kore",type:"prebuilt"}]});
};
function req(path:string,method="GET",body?:unknown,headers:Record<string,string>={"X-Tini-Api-Key":key}) {
  return new Request(base+path,{method,headers:{...headers,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
test("static files and public health do not call Google",async()=>{
  const before=count;
  assert.equal(await (await handleRequest(req("/","GET",undefined,{}),env,upstream)).text(),"static asset");
  assert.equal((await handleRequest(req("/api/health","GET",undefined,{}),env,upstream)).status,200);
  assert.equal(count,before);
});
test("no key or owner-key fallback, unknown routes, cross-site, insecure URL and oversized JSON",async()=>{
  const before=count;
  assert.equal((await handleRequest(req("/api/voices?scope=custom","GET",undefined,{}),env,upstream)).status,401);
  assert.equal((await handleRequest(req("/api/not-allowed"),env,upstream)).status,404);
  assert.equal((await handleRequest(req("/api/voices?scope=studio","GET",undefined,{"X-Tini-Api-Key":key,origin:"https://other.example"}),env,upstream)).status,403);
  assert.equal((await handleRequest(new Request("http://tini-lab.example/api/health"),env,upstream)).status,403);
  assert.equal((await handleRequest(req("/api/voices?scope=studio&url=https://other.example"),env,upstream)).status,400);
  assert.equal((await handleRequest(req("/api/tts/generate","POST",{text:"a".repeat(33000)}),env,upstream)).status,413);
  assert.equal((await handleRequest(req("/api/tts/generate","POST",{text:"Hi",voiceId:"Kore",model:"unapproved"}),env,upstream)).status,400);
  assert.equal(count,before);
});
test("TTS request streams provider result with no-store",async()=>{
  const res=await handleRequest(req("/api/tts/generate","POST",{text:"Merhaba Türkiye!",voiceId:"Kore",style:"Doğal"}),env,upstream);
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control")!,/no-store/);
  assert.equal(res.headers.get("X-Tini-Response-Format"),"gemini-rest");
  assert.equal((await res.json()).steps[0].content[0].data,fixture);
});
test("provider error redacted, one request only",async()=>{
  let attempts=0;
  const res=await handleRequest(req("/api/voices?scope=custom"),env,async()=>{attempts++;return response({secret:"sensitive upstream text"},429)});
  assert.equal(res.status,429);
  assert.equal(attempts,1);
  assert.doesNotMatch(await res.text(),/sensitive/);
});
test("voice design, adult group validation and deletion",async()=>{
  assert.equal((await handleRequest(req("/api/voices/design","POST",{displayName:"Deneme",gender:"female",ageGroup:"child"}),env,upstream)).status,400);
  const res=await handleRequest(req("/api/voices/design","POST",{displayName:"Deneme",gender:"female",ageGroup:"young_adult",traits:["Doğal"]}),env,upstream);
  assert.equal(res.status,201);
  assert.equal((await res.json()).id,"voice_test");
  assert.equal((await handleRequest(req("/api/voices/Kore","DELETE"),env,upstream)).status,404);
  assert.deepEqual(await (await handleRequest(req("/api/voices/voice_test","DELETE"),env,upstream)).json(),{deleted:true,id:"voice_test"});
});
test("browser uses user key only, converts REST audio, merges voices, closes session",async()=>{
  const old=globalThis.fetch;
  globalThis.fetch=async (path,init)=>{
    assert.match(String(path),/^\/api\//);
    assert.equal(init?.credentials,"omit");
    return handleRequest(new Request(base+String(path),init),env,upstream);
  };
  try {
    const session=createApiSession(key);
    const voices=await(await session.request("/api/voices")).json();
    assert.deepEqual(voices.voices.map((v:any)=>v.id),["voice_test","Kore"]);
    const result=await(await session.request("/api/tts/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:"Merhaba Türkiye!",voiceId:"Kore"})})).json();
    assert.equal(result.audioBase64,fixture);
    const wav=Uint8Array.from(Buffer.from(result.audioBase64,"base64")).buffer;
    assert.equal(parseWavToMonoPcm(wav,result.mimeType).sampleRate,24000);
    const designed=await(await session.request("/api/voices/design",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({displayName:"Deneme",gender:"female",ageGroup:"young_adult"})})).json();
    assert.equal(designed.voice.id,"voice_test");
    await assert.rejects(session.request("https://outside.example/api/voices"));
    session.close();
    await assert.rejects(session.request("/api/voices"));
  } finally { globalThis.fetch=old; }
});

test("WAV decoding, speed/pitch processing and MP3 encoding remain intact", async()=>{
  const {encodeMonoPcmToMp3,processAudioSpeedPitch}=await import("../src/lib/audioEngine");
  const original=encodeMonoPcmToWav(Float32Array.from({length:24000},(_,i)=>Math.sin(i*Math.PI*2*220/24000)*0.12),24000);
  const pcm=parseWavToMonoPcm(original,"audio/wav");
  assert.equal(pcm.samples.length,24000);
  const adjusted=processAudioSpeedPitch(pcm,1.2,-1);
  assert.ok(adjusted.samples.length>0 && adjusted.samples.length<pcm.samples.length);
  const mp3=encodeMonoPcmToMp3(adjusted,128);
  assert.equal(mp3.type,"audio/mpeg");
  assert.ok(mp3.size>100);
});
test("separate callers use their own keys, no private default voices",async()=>{
  const {createStarterProfiles}=await import("../src/lib/presets");
  assert.ok(createStarterProfiles().every(p=>p.voiceType==="prebuilt"&&!p.voiceId.startsWith("voice_")));
  const keys:string[]=[];
  const spy:typeof fetch=async(_,init)=>{keys.push(new Headers(init?.headers).get("x-goog-api-key")!);return response({voices:[]});};
  const second="SECOND_FAKE_KEY_9876543210";
  await handleRequest(req("/api/voices?scope=custom"),env,spy);
  await handleRequest(req("/api/voices?scope=custom","GET",undefined,{"X-Tini-Api-Key":second}),env,spy);
  assert.deepEqual(keys,[key,second]);
});
