import { Mp3Encoder } from "@breezystack/lamejs";
import { SimpleFilter, SoundTouch } from "soundtouchjs";
import type { PronunciationEntry } from "../types/studio";

export interface DecodedPcm {
  samples: Float32Array;
  sampleRate: number;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Parses a RIFF/WAVE buffer (or falls back to raw 24kHz 16-bit LE mono PCM)
 * into normalized mono Float32 samples in [-1, 1].
 */
export function parseWavToMonoPcm(
  buffer: ArrayBuffer,
  fallbackMimeType = "audio/wav"
): DecodedPcm {
  const view = new DataView(buffer);
  const isRiff =
    buffer.byteLength >= 44 &&
    view.getUint32(0, false) === 0x52494646 && // "RIFF"
    view.getUint32(8, false) === 0x57415645; // "WAVE"

  if (!isRiff) {
    // Only valid raw PCM is accepted; do not mistake compressed audio for PCM.
    if (!/^(audio\/(l16|pcm|x-pcm|wav))(;|$)/i.test(fallbackMimeType) || buffer.byteLength < 2 || buffer.byteLength % 2 !== 0) {
      throw new Error("Desteklenmeyen veya boş ses biçimi.");
    }
    const rateMatch = fallbackMimeType.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const sampleCount = Math.floor(buffer.byteLength / 2);
    const samples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      samples[i] = view.getInt16(i * 2, true) / 32768;
    }
    return { samples, sampleRate };
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let audioFormat = 1;
  let dataOffset = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = view.getUint32(offset, false);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;

    if (chunkId === 0x666d7420 && chunkSize >= 16) {
      // "fmt "
      audioFormat = view.getUint16(payloadStart, true);
      numChannels = view.getUint16(payloadStart + 2, true);
      sampleRate = view.getUint32(payloadStart + 4, true);
      bitsPerSample = view.getUint16(payloadStart + 14, true);
    } else if (chunkId === 0x64617461) {
      // "data"
      dataOffset = payloadStart;
      dataLength = Math.min(chunkSize, buffer.byteLength - payloadStart);
      break;
    }

    // Chunks are word-aligned (padded to even byte boundary)
    offset = payloadStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataLength <= 0) {
    throw new Error("Ses verisinde geçerli PCM veri bölümü bulunamadı.");
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameSize = bytesPerSample * Math.max(1, numChannels);
  const frameCount = Math.floor(dataLength / frameSize);
  const mono = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame++) {
    let sum = 0;
    const frameStart = dataOffset + frame * frameSize;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = frameStart + ch * bytesPerSample;
      let val = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        val = view.getFloat32(pos, true);
      } else if (bitsPerSample === 16) {
        val = view.getInt16(pos, true) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(pos);
        const b1 = view.getUint8(pos + 1);
        const b2 = view.getInt8(pos + 2);
        const int24 = (b2 << 16) | (b1 << 8) | b0;
        val = int24 / 8388608;
      } else if (bitsPerSample === 8) {
        val = (view.getUint8(pos) - 128) / 128;
      }
      sum += val;
    }
    mono[frame] = Math.max(-1, Math.min(1, sum / numChannels));
  }

  return { samples: mono, sampleRate };
}

/**
 * Encodes mono Float32 PCM samples into a valid 16-bit RIFF/WAVE ArrayBuffer.
 */
export function encodeMonoPcmToWav(
  samples: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");

  // fmt chunk
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function resampleLinear(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    out[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return out;
}

/**
 * Merges multiple decoded PCM segments with a natural silence gap between them.
 */
export function mergePcmSegments(
  segments: DecodedPcm[],
  gapMs = 180
): DecodedPcm {
  if (segments.length === 0) {
    return { samples: new Float32Array(0), sampleRate: 24000 };
  }
  if (segments.length === 1) {
    return segments[0];
  }

  const targetRate = segments[0].sampleRate;
  const gapFrames = Math.round((gapMs / 1000) * targetRate);
  const normalized = segments.map((seg) =>
    seg.sampleRate === targetRate
      ? seg.samples
      : resampleLinear(seg.samples, seg.sampleRate, targetRate)
  );

  const totalLength =
    normalized.reduce((acc, s) => acc + s.length, 0) +
    gapFrames * (normalized.length - 1);

  const merged = new Float32Array(totalLength);
  let cursor = 0;
  for (let i = 0; i < normalized.length; i++) {
    merged.set(normalized[i], cursor);
    cursor += normalized[i].length;
    if (i < normalized.length - 1) {
      cursor += gapFrames;
    }
  }

  return { samples: merged, sampleRate: targetRate };
}

/**
 * Applies exact independent WSOLA time-stretching (speed) and pitch shifting
 * (semitones) using SoundTouch to preserve vocal identity and minimize distortion.
 */
export function processAudioSpeedPitch(
  pcm: DecodedPcm,
  speed: number,
  pitchSemitones: number
): DecodedPcm {
  const safeSpeed = Math.max(0.5, Math.min(2.0, speed));
  const safePitch = Math.max(-12, Math.min(12, pitchSemitones));

  if (Math.abs(safeSpeed - 1.0) < 0.005 && Math.abs(safePitch) < 0.05) {
    return pcm;
  }

  const input = pcm.samples;
  if (input.length === 0) return pcm;

  const soundtouch = new SoundTouch();
  soundtouch.tempo = safeSpeed;
  soundtouch.pitchSemitones = safePitch;

  const source = {
    extract(target: Float32Array, numFrames: number, position: number): number {
      const available = Math.min(numFrames, input.length - position);
      if (available <= 0) return 0;
      for (let i = 0; i < available; i++) {
        const s = input[position + i];
        target[i * 2] = s;
        target[i * 2 + 1] = s;
      }
      return available;
    },
  };

  const filter = new SimpleFilter(source, soundtouch);
  const blockFrames = 4096;
  const interleaved = new Float32Array(blockFrames * 2);
  const chunks: Float32Array[] = [];
  let totalFrames = 0;
  let guardIterations = 0;
  const maxIterations = Math.ceil((input.length / safeSpeed) / blockFrames) + 64;

  while (guardIterations < maxIterations) {
    guardIterations++;
    const extracted = filter.extract(interleaved, blockFrames);
    if (extracted <= 0) break;
    const monoChunk = new Float32Array(extracted);
    for (let i = 0; i < extracted; i++) {
      const s = (interleaved[i * 2] + interleaved[i * 2 + 1]) * 0.5;
      monoChunk[i] = Math.max(-1, Math.min(1, s));
    }
    chunks.push(monoChunk);
    totalFrames += extracted;
  }

  if (totalFrames === 0) return pcm;

  const result = new Float32Array(totalFrames);
  let cursor = 0;
  for (const ch of chunks) {
    result.set(ch, cursor);
    cursor += ch.length;
  }

  return { samples: result, sampleRate: pcm.sampleRate };
}

/**
 * Encodes mono Float32 PCM samples into a real MPEG Layer III (MP3) Blob
 * using @breezystack/lamejs.
 */
export function encodeMonoPcmToMp3(pcm: DecodedPcm, kbps = 128): Blob {
  const int16 = new Int16Array(pcm.samples.length);
  for (let i = 0; i < pcm.samples.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm.samples[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const encoder = new Mp3Encoder(1, pcm.sampleRate, kbps);
  const frameSize = 1152;
  const mp3Parts: ArrayBuffer[] = [];

  for (let i = 0; i < int16.length; i += frameSize) {
    const slice = int16.subarray(i, i + frameSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded && encoded.length > 0) {
      const copy = new Uint8Array(encoded.length);
      copy.set(encoded);
      mp3Parts.push(copy.buffer);
    }
  }

  const flushed = encoder.flush();
  if (flushed && flushed.length > 0) {
    const copy = new Uint8Array(flushed.length);
    copy.set(flushed);
    mp3Parts.push(copy.buffer);
  }

  return new Blob(mp3Parts, { type: "audio/mpeg" });
}

/**
 * Extracts normalized waveform peak amplitudes for crisp canvas rendering.
 */
export function extractWaveformPeaks(
  samples: Float32Array,
  barCount = 120
): number[] {
  if (samples.length === 0 || barCount <= 0) return new Array(barCount).fill(0);
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = i === barCount - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  const scale = maxPeak > 0.001 ? 1 / maxPeak : 1;
  return peaks.map((p) => Math.max(0.06, Math.min(1, p * scale)));
}

const TURKISH_ABBREVIATIONS = new Set([
  "dr",
  "prof",
  "doç",
  "yrd",
  "av",
  "vb",
  "vs",
  "ör",
  "bkz",
  "st",
  "yy",
  "cad",
  "sok",
  "no",
  "tel",
  "m",
  "cm",
  "km",
  "kg",
  "t.c",
  "a.ş",
  "ltd",
  "şti",
]);

/**
 * Splits long Turkish text into generation chunks ONLY at natural sentence
 * boundaries (preserving exact text order and punctuation).
 */
export function splitTurkishTextIntoChunks(
  rawText: string,
  maxChars = 1400
): string[] {
  const text = rawText.trim();
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  // First split by paragraph breaks while preserving internal text
  const paragraphs = text.split(/\n{2,}/);
  const sentences: string[] = [];

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;

    // Walk character by character to detect true sentence boundaries
    let start = 0;
    for (let i = 0; i < trimmedPara.length; i++) {
      const ch = trimmedPara[i];
      const next = trimmedPara[i + 1] ?? "";
      const isTerminator = ch === "." || ch === "!" || ch === "?" || ch === "…";
      const followedByBoundary = next === "" || /\s/.test(next);

      if (isTerminator && followedByBoundary) {
        if (ch === ".") {
          // Check Turkish abbreviation before the period
          const before = trimmedPara.slice(start, i);
          const lastWordMatch = before.match(/([a-zA-ZçğıİöşüÇĞÖŞÜ.]+)$/);
          const lastWord = (lastWordMatch?.[1] || "")
            .toLocaleLowerCase("tr-TR")
            .replace(/^\.+/, "");
          if (
            TURKISH_ABBREVIATIONS.has(lastWord) ||
            (lastWord.length === 1 && /[a-zçğıöşü]/.test(lastWord))
          ) {
            continue;
          }
        }
        const piece = trimmedPara.slice(start, i + 1).trim();
        if (piece) sentences.push(piece);
        start = i + 1;
      }
    }

    const tail = trimmedPara.slice(start).trim();
    if (tail) sentences.push(tail);
  }

  // Group sentences into chunks <= maxChars
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxChars) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);

  // If a single extraordinarily long sentence exceeds maxChars, keep it intact
  // unless it exceeds the server hard cap (3500 chars), in which case split at clause boundary.
  const finalChunks: string[] = [];
  for (const chunk of chunks) {
    if (chunk.length <= 3200) {
      finalChunks.push(chunk);
      continue;
    }
    const subParts = chunk.split(/([,;:]\s+)/);
    let acc = "";
    for (const part of subParts) {
      if (acc.length + part.length > 2600 && acc.trim()) {
        finalChunks.push(acc.trim());
        acc = part;
      } else {
        acc += part;
      }
    }
    if (acc.trim()) finalChunks.push(acc.trim());
  }

  return finalChunks;
}

/**
 * Applies optional custom pronunciation dictionary replacements ONLY to the
 * outgoing TTS payload string. Never mutates the visible transcript in the editor.
 */
export function applyPronunciationDictionary(
  text: string,
  entries: PronunciationEntry[]
): string {
  const active = entries.filter(
    (e) => e.enabled && e.term.trim() && e.pronunciation.trim()
  );
  if (active.length === 0) return text;

  let output = text;
  // Apply longer terms first so multi-word phrases replace before substrings
  const sorted = [...active].sort((a, b) => b.term.length - a.term.length);
  for (const entry of sorted) {
    const escaped = entry.term.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
      "giu"
    );
    output = output.replace(regex, entry.pronunciation.trim());
  }
  return output;
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
