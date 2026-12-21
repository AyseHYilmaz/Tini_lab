declare module "soundtouchjs" {
  export interface SoundSource {
    extract(target: Float32Array, numFrames: number, position: number): number;
  }

  export class SoundTouch {
    constructor();
    tempo: number;
    pitch: number;
    pitchSemitones: number;
    rate: number;
    clear(): void;
  }

  export class SimpleFilter {
    constructor(sourceSound: SoundSource, pipe: SoundTouch, callback?: () => void);
    position: number;
    sourcePosition: number;
    extract(target: Float32Array, numFrames: number): number;
  }
}
