// Shared types between client and server.
// The server is authoritative: clients only ever receive a per-player RoomView.

export type QuestionMode = 'yesno' | 'open' | 'both';
/** all_correct: round ends when every guesser is correct (or time runs out).
 *  first_correct: round ends at the first correct guess (or time runs out). */
export type EndRule = 'all_correct' | 'first_correct';

export interface RoomSettings {
  maxPlayers: number; // 2–8
  roundsPerPlayer: number; // number of times each player becomes Question Setter
  roundSeconds: number; // asking/guessing phase length
  setterSeconds: number; // time the setter has to enter a secret answer
  questionMode: QuestionMode;
  endRule: EndRule;
  maxGuesses: number; // per player per round, 0 = unlimited
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type RoundPhase = 'setting' | 'asking' | 'reveal';
export type PlayerRole = 'setter' | 'guesser' | null;
export type YesNo = 'yes' | 'no' | 'unsure';
export type QuestionKind = 'yesno' | 'open';

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  online: boolean;
  ready: boolean;
  isHost: boolean;
  role: PlayerRole;
  score: number;
  correctGuesses: number;
  setterRounds: number;
  joinedMidGame: boolean;
}

export interface QuestionItem {
  id: string;
  askerId: string;
  kind: QuestionKind;
  text: string;
  reply: { yesno?: YesNo; text?: string } | null;
  askedAt: number;
  repliedAt: number | null;
}

export interface GuessFeedItem {
  id: string;
  playerId: string;
  /** Wrong guesses are shown to everyone; correct guess text is hidden (null) until reveal. */
  text: string | null;
  correct: boolean;
  points: number;
  at: number;
}

export type RoundEndReason =
  | 'all_correct'
  | 'first_correct'
  | 'timeout'
  | 'setter_left'
  | 'setter_timeout'
  | 'not_enough_players';

export interface RoundSummary {
  index: number;
  setterId: string;
  setterName: string;
  answer: string | null; // null when the setter never submitted
  alternatives: string[];
  category: string | null; // AnswerCategoryId chosen by the setter
  endReason: RoundEndReason;
  correct: { playerId: string; name: string; points: number; at: number }[];
  setterPoints: number;
  questionCount: number;
  guessCount: number;
}

export interface RoundView {
  index: number; // 0-based
  total: number;
  setterId: string;
  phase: RoundPhase;
  phaseEndsAt: number; // epoch ms (server clock)
  /** Broad direction (AnswerCategoryId) of the secret answer; public once the setter submits. */
  category: string | null;
  questions: QuestionItem[];
  guesses: GuessFeedItem[];
  /** Only present for the Question Setter while the round is unrevealed. */
  mySecret?: { answer: string; alternatives: string[] };
  myGuessCount: number;
  iAmCorrect: boolean;
  summary?: RoundSummary; // present during reveal
}

export interface Standing {
  playerId: string;
  name: string;
  avatar: string;
  score: number;
  correctGuesses: number;
  setterRounds: number;
  rank: number;
}

export interface RoomView {
  code: string;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings;
  players: PublicPlayer[];
  meId: string;
  round: RoundView | null;
  history: RoundSummary[];
  standings: Standing[] | null; // present when finished
  serverNow: number;
}

export interface Session {
  playerId: string;
  token: string;
  code: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
}

export type Ack<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

export interface JoinResult {
  room: RoomView;
  session: Session;
}

export interface GuessResult {
  correct: boolean;
  points: number;
}

// ---------- client -> server payloads ----------
export interface CreateRoomPayload {
  name: string;
  avatar: string;
  profileId?: string;
  settings?: Partial<RoomSettings>;
}
export interface JoinRoomPayload {
  code: string;
  name: string;
  avatar: string;
  profileId?: string;
}
export interface ReconnectPayload {
  code: string;
  playerId: string;
  token: string;
}
export interface ProfilePayload {
  name?: string;
  avatar?: string;
}
export interface ReadyPayload {
  ready: boolean;
}
export interface AnswerSubmitPayload {
  answer: string;
  /** Required broad direction, one of ANSWER_CATEGORIES ids. */
  category: string;
  alternatives?: string[];
}
export interface QuestionSubmitPayload {
  kind: QuestionKind;
  text: string;
}
export interface QuestionReplyPayload {
  questionId: string;
  yesno?: YesNo;
  text?: string;
}
export interface GuessSubmitPayload {
  text: string;
}

// ---------- server -> client notification payloads ----------
export interface NotifyPlayer {
  playerId: string;
  name: string;
}
export interface NotifyRoundStart {
  index: number;
  total: number;
  setterId: string;
  setterName: string;
  phaseEndsAt: number;
}
export interface NotifyGameUpdate {
  phase: RoundPhase | null;
  roundIndex: number | null;
  phaseEndsAt: number | null;
}
export interface NotifyGuessResult {
  playerId: string;
  name: string;
  correct: boolean;
  points: number;
  first: boolean;
}
export interface NotifyScoreUpdate {
  scores: { playerId: string; score: number }[];
}
export interface NotifyQuestion {
  question: QuestionItem;
}
