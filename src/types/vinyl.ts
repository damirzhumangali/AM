export type SleeveTheme =
  | 'am'
  | 'wiped-out'
  | 'i-love-you'
  | 'hard-to-imagine'
  | 'kind-of-blue'
  | 'elephant'
  | 'ram'
  | 'currents'
  | 'modal-soul'
  | 'custom';

export type SynthStyle =
  | 'arctic-fuzz'
  | 'modal-jazz'
  | 'garage-rock'
  | 'french-disco'
  | 'psych-synth'
  | 'lofi-soul';

export interface SynthPreset {
  style: SynthStyle;
  bpm: number;
  rootMidi: number;
  scale: number[];
  chords: number[][];
  bassPattern: number[];
  leadPattern: (number | null)[];
  swing?: number;
}

export interface Track {
  id: string;
  title: string;
  duration: number; // full album track duration in seconds (for label & groove proportions)
  playableDuration?: number; // actual audio stream duration (e.g. ~30s for online previews)
  isPreview?: boolean;
  synthPreset: SynthPreset;
  audioUrl?: string;
}

export interface Album {
  id: string;
  itunesCollectionId?: number;
  title: string;
  artist: string;
  year: number;
  genre: string;
  sleeveTheme: SleeveTheme;
  sleeveColor: string;
  sleeveSecondaryColor: string;
  customCoverUrl?: string;
  labelColor: string;
  labelTextColor: string;
  labelRingColor?: string;
  rpmDefault: 33 | 45;
  tracks: Track[];
  sideBTracks?: Track[];
}

export type RecordStage = 'sleeve' | 'pulled' | 'platter';
export type TonearmStage = 'parked' | 'cued' | 'dropped';
export type TurntableSpeed = 33 | 45;
