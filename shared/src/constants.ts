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

/**
 * Broad "direction" the Question Setter must choose for every answer, shown to
 * everyone once the round starts. Deliberately a fixed list of wide categories,
 * so guessers are not guessing blind but the hint can never give the answer away.
 */
export const ANSWER_CATEGORIES = [
  { id: 'animal', label: '動物', emoji: '🐾', hint: '各種動物、昆蟲、海洋生物' },
  { id: 'food', label: '食物飲料', emoji: '🍜', hint: '吃的、喝的、零食、料理' },
  { id: 'person', label: '人物角色', emoji: '🧑', hint: '真實人物、卡通或故事角色' },
  { id: 'place', label: '地點', emoji: '🗺️', hint: '國家、城市、建築、場所' },
  { id: 'object', label: '日常物品', emoji: '📦', hint: '用品、工具、家電、交通工具' },
  { id: 'nature', label: '自然現象', emoji: '🌿', hint: '植物、天氣、天文、地形' },
  { id: 'media', label: '作品娛樂', emoji: '🎬', hint: '電影、動漫、遊戲、歌曲、書' },
  { id: 'activity', label: '活動運動', emoji: '⚽', hint: '運動、興趣、節日、事件' },
  { id: 'job', label: '職業身分', emoji: '💼', hint: '工作、職稱、身分' },
  { id: 'abstract', label: '抽象概念', emoji: '💭', hint: '感覺、想法、其他都不像的' },
] as const;
export type AnswerCategoryId = (typeof ANSWER_CATEGORIES)[number]['id'];
export const ANSWER_CATEGORY_IDS = ANSWER_CATEGORIES.map((c) => c.id) as [AnswerCategoryId, ...AnswerCategoryId[]];
export function categoryOf(id: string | null | undefined) {
  return ANSWER_CATEGORIES.find((c) => c.id === id) ?? null;
}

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
