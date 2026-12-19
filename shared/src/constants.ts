import type { RoomSettings } from './types';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export const SCORING = {
  firstCorrect: 10,
  laterCorrect: 5,
  setterComplete: 3,
} as const;

export const LIMITS = {
  nameMax: 16,
  answerMax: 60,
  alternativesMax: 5,
  questionMax: 120,
  replyMax: 120,
  guessMax: 60,
  questionsPerRound: 200,
  guessesPerRound: 400,
} as const;

export const SETTING_BOUNDS = {
  maxPlayers: { min: MIN_PLAYERS, max: MAX_PLAYERS },
  roundsPerPlayer: { min: 1, max: 3 },
  roundSeconds: { min: 30, max: 600 },
  setterSeconds: { min: 20, max: 180 },
  maxGuesses: { min: 0, max: 20 },
} as const;

export const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: 8,
  roundsPerPlayer: 1,
  roundSeconds: 120,
  setterSeconds: 60,
  questionMode: 'both',
  endRule: 'all_correct',
  maxGuesses: 0,
};

/** Seconds the round-results screen is shown before the next round starts automatically. */
export const REVEAL_SECONDS = 12;

/** Room code alphabet: no I / O to avoid confusion with 1 / 0. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;

export const AVATARS = [
  'fox', 'owl', 'panda', 'tiger', 'whale', 'octopus', 'penguin', 'koala',
  'lion', 'frog', 'cat', 'dog', 'rabbit', 'bear', 'unicorn', 'dragon',
] as const;
export type AvatarId = (typeof AVATARS)[number];

export const AVATAR_EMOJI: Record<AvatarId, string> = {
  fox: '🦊', owl: '🦉', panda: '🐼', tiger: '🐯', whale: '🐳', octopus: '🐙', penguin: '🐧', koala: '🐨',
  lion: '🦁', frog: '🐸', cat: '🐱', dog: '🐶', rabbit: '🐰', bear: '🐻', unicorn: '🦄', dragon: '🐲',
};

/** Two-stop gradient per avatar, tuned for the dark navy theme. */
export const AVATAR_TINT: Record<AvatarId, [string, string]> = {
  fox: ['#7c3a2d', '#3b1f2b'], owl: ['#5b4a2e', '#2a2333'], panda: ['#3f4656', '#1f2233'],
  tiger: ['#7a4b1f', '#33222a'], whale: ['#1f4f7a', '#1a2440'], octopus: ['#6b2f5f', '#2a1c38'],
  penguin: ['#2d3f66', '#181f36'], koala: ['#4a5262', '#222633'], lion: ['#7a5a1f', '#33281f'],
  frog: ['#2f5f3f', '#1a2a2a'], cat: ['#5f4a6b', '#251f36'], dog: ['#6b4f3a', '#2a2129'],
  rabbit: ['#6b4f66', '#2a1f33'], bear: ['#5a3f2f', '#261e24'], unicorn: ['#5a3f7a', '#221a3a'],
  dragon: ['#2f6b5f', '#18292e'],
};

export function isAvatar(v: string): v is AvatarId {
  return (AVATARS as readonly string[]).includes(v);
}
