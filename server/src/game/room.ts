import { randomBytes, randomUUID } from 'node:crypto';
import {
  type AnswerCategoryId,
  DEFAULT_SETTINGS,
  LIMITS,
  MIN_PLAYERS,
  REVEAL_SECONDS,
  SCORING,
  SETTING_BOUNDS,
  categoryOf,
  isAvatar,
} from '@shared/constants';
import { normalizeAnswer, sanitizeText } from '@shared/text';
import type {
  GuessFeedItem,
  GuessResult,
  PublicPlayer,
  QuestionItem,
  QuestionKind,
  RoomSettings,
  RoomStatus,
  RoomView,
  RoundEndReason,
  RoundPhase,
  RoundSummary,
  RoundView,
  Standing,
  YesNo,
} from '@shared/types';
import type { Persistence } from '../db/persistence';
import { E } from './errors';

export interface RoomTiming {
  /** How long an offline player stays in a lobby / finished room before being removed. */
  lobbyGraceMs: number;
  /** How long the Question Setter may be offline before their round is ended. */
  setterGraceMs: number;
  /** How long the host may be offline before host is handed to someone else. */
  hostGraceMs: number;
  /** How long a room with nobody online survives. */
  emptyRoomMs: number;
  revealMs: number;
}

export const DEFAULT_TIMING: RoomTiming = {
  lobbyGraceMs: 2 * 60_000,
  setterGraceMs: 30_000,
  hostGraceMs: 20_000,
  emptyRoomMs: 10 * 60_000,
  revealMs: REVEAL_SECONDS * 1000,
};

export interface RoomDeps {
  persistence: Persistence;
  /** A state change happened: send fresh per-player snapshots. */
  onChange: (room: Room) => void;
  /** A notification for everyone in the room (toasts, sounds, animations). */
  onNotify: (room: Room, event: string, payload: unknown) => void;
  /** Room has no players left (or was abandoned) and should be dropped. */
  onEmpty: (room: Room) => void;
  timing?: Partial<RoomTiming>;
  now?: () => number;
}

export interface PlayerState {
  id: string;
  token: string;
  profileId: string | null;
  name: string;
  avatar: string;
  online: boolean;
  ready: boolean;
  joinedAt: number;
  joinedMidGame: boolean;
  score: number;
  correctGuesses: number;
  setterRounds: number;
  timers: NodeJS.Timeout[];
}

interface RoundState {
  id: string;
  index: number;
  setterId: string;
  phase: RoundPhase;
  phaseEndsAt: number;
  answer: string | null;
  alternatives: string[];
  category: AnswerCategoryId | null;
  accepted: Set<string>; // normalized accepted answers
  questions: QuestionItem[];
  guesses: GuessFeedItem[];
  guessCounts: Map<string, number>;
  tried: Map<string, Set<string>>; // playerId -> normalized wrong guesses
  correct: { playerId: string; points: number; at: number }[];
  summary: RoundSummary | null;
}

interface GameState {
  id: string;
  rotation: string[]; // setter player id per round
  roundIndex: number;
  round: RoundState | null;
}

export function clampSettings(base: RoomSettings, patch: Partial<RoomSettings>): RoomSettings {
  const next = { ...base };
  const num = (k: keyof typeof SETTING_BOUNDS) => {
    const v = patch[k];
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw E.invalidSettings();
    const { min, max } = SETTING_BOUNDS[k];
    next[k] = Math.min(max, Math.max(min, Math.round(v)));
  };
  num('maxPlayers');
  num('roundsPerPlayer');
  num('roundSeconds');
  num('setterSeconds');
  num('maxGuesses');
  if (patch.questionMode !== undefined) {
    if (!['yesno', 'open', 'both'].includes(patch.questionMode)) throw E.invalidSettings();
    next.questionMode = patch.questionMode;
  }
  if (patch.endRule !== undefined) {
    if (!['all_correct', 'first_correct'].includes(patch.endRule)) throw E.invalidSettings();
    next.endRule = patch.endRule;
  }
  return next;
}

const COMPLETED_REASONS: RoundEndReason[] = ['all_correct', 'first_correct', 'timeout'];

export class Room {
  readonly id = randomUUID();
  readonly createdAt: number;
  hostId = '';
  status: RoomStatus = 'lobby';
  settings: RoomSettings;
  readonly players = new Map<string, PlayerState>();
  history: RoundSummary[] = [];
  standings: Standing[] | null = null;
  private game: GameState | null = null;
  private phaseTimer: NodeJS.Timeout | null = null;
  private emptyTimer: NodeJS.Timeout | null = null;
  private destroyed = false;
  private readonly timing: RoomTiming;
  private readonly now: () => number;

  constructor(
    readonly code: string,
    private readonly deps: RoomDeps,
    settings?: Partial<RoomSettings>,
  ) {
    this.timing = { ...DEFAULT_TIMING, ...deps.timing };
    this.now = deps.now ?? Date.now;
    this.createdAt = this.now();
    this.settings = clampSettings(DEFAULT_SETTINGS, settings ?? {});
    deps.persistence.roomCreated({ id: this.id, code, settings: this.settings, createdAt: this.createdAt });
  }

  // ------------------------------------------------------------------ players

  get isDestroyed() {
    return this.destroyed;
  }

  get onlineCount() {
    let n = 0;
    for (const p of this.players.values()) if (p.online) n++;
    return n;
  }

  get currentRound(): RoundState | null {
    return this.game?.round ?? null;
  }

  get totalRounds(): number {
    return this.game?.rotation.length ?? 0;
  }

  addPlayer(input: { name: string; avatar: string; profileId?: string | null }): PlayerState {
    if (this.destroyed) throw E.roomNotFound();
    if (this.players.size >= this.settings.maxPlayers) throw E.roomFull();
    const name = this.uniqueName(this.cleanName(input.name));
    const player: PlayerState = {
      id: randomUUID(),
      token: randomBytes(24).toString('base64url'),
      profileId: input.profileId ?? null,
      name,
      avatar: isAvatar(input.avatar) ? input.avatar : 'fox',
      online: true,
      ready: false,
      joinedAt: this.now(),
      joinedMidGame: this.status === 'playing',
      score: 0,
      correctGuesses: 0,
      setterRounds: 0,
      timers: [],
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    if (this.status === 'playing' && this.game) {
      // Late joiner: give them one Question Setter turn at the end of the rotation.
      this.game.rotation.push(player.id);
    }
    this.cancelEmptyTimer();
    this.deps.persistence.playerJoined({
      id: player.id,
      roomId: this.id,
      profileId: player.profileId,
      name: player.name,
      avatar: player.avatar,
      isHost: this.hostId === player.id,
      joinedAt: player.joinedAt,
    });
    this.deps.onNotify(this, 'player:joined', { playerId: player.id, name: player.name });
    this.changed();
    return player;
  }

  authenticate(playerId: string, token: string): PlayerState {
    const p = this.players.get(playerId);
    if (!p || p.token.length !== token.length || p.token !== token) throw E.badSession();
    return p;
  }

  setOnline(playerId: string, online: boolean) {
    const p = this.players.get(playerId);
    if (!p || p.online === online) return;
    p.online = online;
    if (online) {
      this.clearPlayerTimers(p);
      this.cancelEmptyTimer();
      this.deps.onNotify(this, 'player:reconnect', { playerId: p.id, name: p.name });
    } else {
      this.deps.onNotify(this, 'player:disconnect', { playerId: p.id, name: p.name });
      this.scheduleOfflineHandling(p);
      // A guesser dropping can complete an "everyone guessed" round.
      this.checkAllCorrect();
      if (this.onlineCount === 0) this.startEmptyTimer();
    }
    this.changed();
  }

  /** Explicit leave (or removal after a long disconnect). */
  removePlayer(playerId: string) {
    const p = this.players.get(playerId);
    if (!p) return;
    this.clearPlayerTimers(p);
    this.players.delete(playerId);
    this.deps.persistence.playerUpdated({ id: p.id, leftAt: this.now() });
    this.deps.onNotify(this, 'player:left', { playerId: p.id, name: p.name });

    if (this.players.size === 0) {
      this.destroy();
      this.deps.onEmpty(this);
      return;
    }
    if (this.hostId === playerId) this.transferHost();

    if (this.status === 'playing' && this.game) {
      const g = this.game;
      // Drop the player's future turns.
      g.rotation = g.rotation.filter((id, i) => i <= g.roundIndex || id !== playerId);
      const r = g.round;
      if (this.players.size < MIN_PLAYERS) {
        if (r && r.phase !== 'reveal') this.endRound('not_enough_players', { advance: false });
        this.endGame();
        return;
      }
      if (r && r.setterId === playerId && r.phase !== 'reveal') {
        this.endRound('setter_left');
      } else {
        this.checkAllCorrect();
      }
    }
    this.changed();
  }

  setProfile(playerId: string, patch: { name?: string; avatar?: string }) {
    const p = this.mustPlayer(playerId);
    if (patch.name !== undefined) {
      if (this.status === 'playing') throw E.notLobby();
      const name = this.cleanName(patch.name);
      if (name !== p.name) p.name = this.uniqueName(name, p.id);
    }
    if (patch.avatar !== undefined && isAvatar(patch.avatar)) p.avatar = patch.avatar;
    this.deps.persistence.playerUpdated({ id: p.id, name: p.name, avatar: p.avatar });
    this.changed();
  }

  setReady(playerId: string, ready: boolean) {
    const p = this.mustPlayer(playerId);
    if (this.status === 'playing') throw E.notLobby();
    p.ready = ready;
    this.changed();
  }

  updateSettings(playerId: string, patch: Partial<RoomSettings>) {
    this.mustHost(playerId);
    if (this.status === 'playing') throw E.notLobby();
    const next = clampSettings(this.settings, patch);
    if (next.maxPlayers < this.players.size) throw E.tooFewForMax();
    this.settings = next;
    // Settings changed → everyone should re-confirm.
    for (const p of this.players.values()) if (p.id !== this.hostId) p.ready = false;
    this.deps.persistence.roomSettingsUpdated({ id: this.id, settings: next });
    this.deps.onNotify(this, 'room:settings', { settings: next });
    this.changed();
  }

  // ------------------------------------------------------------------ game flow

  startGame(playerId: string) {
    this.mustHost(playerId);
    if (this.status !== 'lobby') throw E.notLobby();
    if (this.players.size < MIN_PLAYERS) throw E.notEnoughPlayers();
    for (const p of this.players.values()) {
      if (p.id !== this.hostId && !p.ready) throw E.notAllReady();
    }
    const order = shuffle([...this.players.keys()]);
    const rotation: string[] = [];
    for (let i = 0; i < this.settings.roundsPerPlayer; i++) rotation.push(...order);
    for (const p of this.players.values()) {
      p.score = 0;
      p.correctGuesses = 0;
      p.setterRounds = 0;
      p.joinedMidGame = false;
    }
    this.history = [];
    this.standings = null;
    this.status = 'playing';
    this.game = { id: randomUUID(), rotation, roundIndex: -1, round: null };
    this.deps.persistence.roomStatus({ id: this.id, status: 'playing' });
    this.deps.persistence.gameStarted({
      id: this.game.id,
      roomId: this.id,
      settings: this.settings,
      totalRounds: rotation.length,
      startedAt: this.now(),
    });
    this.deps.onNotify(this, 'game:start', { totalRounds: rotation.length, order });
    this.beginRound(0);
  }

  submitAnswer(playerId: string, rawAnswer: string, rawCategory: string | undefined, rawAlternatives: string[] = []) {
    const r = this.mustRound();
    if (r.setterId !== playerId) throw E.notSetter();
    if (r.phase !== 'setting') throw E.wrongPhase();
    const category = categoryOf(rawCategory);
    if (!category) throw E.invalidCategory();
    const answer = sanitizeText(rawAnswer, LIMITS.answerMax);
    if (!normalizeAnswer(answer)) throw E.invalidAnswer();
    const alternatives: string[] = [];
    const accepted = new Set([normalizeAnswer(answer)]);
    for (const raw of rawAlternatives.slice(0, LIMITS.alternativesMax)) {
      const alt = sanitizeText(raw, LIMITS.answerMax);
      const n = normalizeAnswer(alt);
      if (!n || accepted.has(n)) continue;
      accepted.add(n);
      alternatives.push(alt);
    }
    r.answer = answer;
    r.alternatives = alternatives;
    r.category = category.id;
    r.accepted = accepted;
    this.setPhase(r, 'asking', this.settings.roundSeconds * 1000);
    const setter = this.players.get(r.setterId);
    this.deps.onNotify(this, 'round:start', {
      index: r.index,
      total: this.totalRounds,
      setterId: r.setterId,
      setterName: setter?.name ?? '',
      phaseEndsAt: r.phaseEndsAt,
      category: category.id,
    });
    this.changed();
  }

  submitQuestion(playerId: string, kind: QuestionKind, rawText: string): QuestionItem {
    const r = this.mustRound();
    this.mustPlayer(playerId);
    if (r.phase !== 'asking') throw E.wrongPhase();
    if (r.setterId === playerId) throw E.setterCannot();
    const mode = this.settings.questionMode;
    if (mode !== 'both' && mode !== kind) throw E.modeNotAllowed();
    const text = sanitizeText(rawText, LIMITS.questionMax);
    if (!text) throw E.emptyText();
    if (r.questions.length >= LIMITS.questionsPerRound) throw E.roundLimit();
    const pending = r.questions.filter((q) => q.askerId === playerId && !q.reply).length;
    if (pending >= 3) throw E.tooManyPending();
    const q: QuestionItem = {
      id: randomUUID(),
      askerId: playerId,
      kind,
      text,
      reply: null,
      askedAt: this.now(),
      repliedAt: null,
    };
    r.questions.push(q);
    this.deps.persistence.questionAsked({ roundId: r.id, question: q });
    this.deps.onNotify(this, 'question:submit', { question: q });
    this.changed();
    return q;
  }

  replyQuestion(playerId: string, questionId: string, yesno?: YesNo, rawText?: string): QuestionItem {
    const r = this.mustRound();
    if (r.setterId !== playerId) throw E.notSetter();
    if (r.phase !== 'asking') throw E.wrongPhase();
    const q = r.questions.find((x) => x.id === questionId);
    if (!q) throw E.questionNotFound();
    if (q.reply) throw E.alreadyReplied();
    const text = rawText !== undefined ? sanitizeText(rawText, LIMITS.replyMax) : '';
    if (q.kind === 'yesno') {
      if (!yesno || !['yes', 'no', 'unsure'].includes(yesno)) throw E.invalidPayload('請選擇 是／否／不確定');
      q.reply = text ? { yesno, text } : { yesno };
    } else {
      if (!text && !yesno) throw E.emptyText();
      q.reply = {};
      if (text) q.reply.text = text;
      if (yesno) q.reply.yesno = yesno;
    }
    q.repliedAt = this.now();
    this.deps.persistence.questionReplied({ id: q.id, ...q.reply, repliedAt: q.repliedAt });
    this.deps.onNotify(this, 'question:reply', { question: q });
    this.changed();
    return q;
  }

  submitGuess(playerId: string, rawText: string): GuessResult {
    const r = this.mustRound();
    const p = this.mustPlayer(playerId);
    if (r.phase !== 'asking') throw E.wrongPhase();
    if (r.setterId === playerId) throw E.setterCannot();
    if (r.correct.some((c) => c.playerId === playerId)) throw E.alreadyCorrect();
    const text = sanitizeText(rawText, LIMITS.guessMax);
    const norm = normalizeAnswer(text);
    if (!norm) throw E.emptyText();
    const tried = r.tried.get(playerId) ?? new Set<string>();
    if (tried.has(norm)) throw E.duplicateGuess();
    const used = r.guessCounts.get(playerId) ?? 0;
    if (this.settings.maxGuesses > 0 && used >= this.settings.maxGuesses) throw E.noGuessesLeft();
    if (r.guesses.length >= LIMITS.guessesPerRound) throw E.roundLimit();

    r.guessCounts.set(playerId, used + 1);
    const correct = r.accepted.has(norm);
    const first = correct && r.correct.length === 0;
    const points = correct ? (first ? SCORING.firstCorrect : SCORING.laterCorrect) : 0;
    const at = this.now();
    const item: GuessFeedItem = { id: randomUUID(), playerId, text: correct ? null : text, correct, points, at };
    r.guesses.push(item);
    if (correct) {
      r.correct.push({ playerId, points, at });
      p.score += points;
      p.correctGuesses += 1;
      this.deps.persistence.scoreAwarded({
        gameId: this.game!.id,
        roundId: r.id,
        playerId,
        points,
        reason: first ? 'first_correct' : 'correct',
        at,
      });
    } else {
      tried.add(norm);
      r.tried.set(playerId, tried);
    }
    this.deps.persistence.guessMade({ id: item.id, roundId: r.id, playerId, text, correct, points, at });
    this.deps.onNotify(this, 'guess:result', { playerId, name: p.name, correct, points, first });
    if (correct) {
      this.deps.onNotify(this, 'score:update', { scores: this.scoreList() });
      if (this.settings.endRule === 'first_correct') {
        this.endRound('first_correct');
      } else {
        this.checkAllCorrect();
      }
    }
    this.changed();
    return { correct, points };
  }

  /** Host may skip the results screen. */
  nextRound(playerId: string) {
    this.mustHost(playerId);
    const r = this.mustRound();
    if (r.phase !== 'reveal') throw E.wrongPhase();
    this.advance();
  }

  /** Host returns a finished room to the lobby for another game. */
  restart(playerId: string) {
    this.mustHost(playerId);
    if (this.status !== 'finished') throw E.wrongPhase();
    this.resetToLobby(true);
  }

  // ------------------------------------------------------------------ views

  viewFor(playerId: string): RoomView {
    const r = this.currentRound;
    const players: PublicPlayer[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      online: p.online,
      ready: p.ready,
      isHost: p.id === this.hostId,
      role: this.status === 'playing' && r ? (r.setterId === p.id ? 'setter' : 'guesser') : null,
      score: p.score,
      correctGuesses: p.correctGuesses,
      setterRounds: p.setterRounds,
      joinedMidGame: p.joinedMidGame,
    }));

    let round: RoundView | null = null;
    if (this.status === 'playing' && r) {
      round = {
        index: r.index,
        total: this.totalRounds,
        setterId: r.setterId,
        phase: r.phase,
        phaseEndsAt: r.phaseEndsAt,
        category: r.category,
        // Copies so that serialization never shares mutable state.
        questions: r.questions.map((q) => ({ ...q, reply: q.reply ? { ...q.reply } : null })),
        guesses: r.guesses.map((g) => ({ ...g })),
        myGuessCount: r.guessCounts.get(playerId) ?? 0,
        iAmCorrect: r.correct.some((c) => c.playerId === playerId),
      };
      if (r.setterId === playerId && r.answer !== null && r.phase !== 'reveal') {
        round.mySecret = { answer: r.answer, alternatives: [...r.alternatives] };
      }
      if (r.phase === 'reveal' && r.summary) {
        round.summary = r.summary;
        // After reveal, correct guess texts can be shown as the answer itself.
      }
    }

    return {
      code: this.code,
      hostId: this.hostId,
      status: this.status,
      settings: { ...this.settings },
      players,
      meId: playerId,
      round,
      history: this.history,
      standings: this.standings,
      serverNow: this.now(),
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearPhaseTimer();
    this.cancelEmptyTimer();
    for (const p of this.players.values()) this.clearPlayerTimers(p);
    this.deps.persistence.roomStatus({ id: this.id, status: 'closed' });
  }

  // ------------------------------------------------------------------ internals

  private beginRound(index: number) {
    const g = this.game!;
    // Skip turns of players who are no longer in the room.
    while (index < g.rotation.length && !this.players.has(g.rotation[index])) index++;
    if (index >= g.rotation.length) {
      this.endGame();
      return;
    }
    g.roundIndex = index;
    const setterId = g.rotation[index];
    const round: RoundState = {
      id: randomUUID(),
      index,
      setterId,
      phase: 'setting',
      phaseEndsAt: 0,
      answer: null,
      alternatives: [],
      category: null,
      accepted: new Set(),
      questions: [],
      guesses: [],
      guessCounts: new Map(),
      tried: new Map(),
      correct: [],
      summary: null,
    };
    g.round = round;
    this.setPhase(round, 'setting', this.settings.setterSeconds * 1000);
    this.deps.persistence.roundStarted({ id: round.id, gameId: g.id, index, setterPlayerId: setterId, startedAt: this.now() });
    const setter = this.players.get(setterId)!;
    this.deps.onNotify(this, 'game:update', { phase: 'setting', roundIndex: index, phaseEndsAt: round.phaseEndsAt });
    if (!setter.online) this.scheduleSetterGrace(setter);
    this.changed();
  }

  private setPhase(r: RoundState, phase: RoundPhase, ms: number) {
    this.clearPhaseTimer();
    r.phase = phase;
    r.phaseEndsAt = this.now() + ms;
    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      if (this.destroyed || this.currentRound !== r) return;
      if (phase === 'setting') this.endRound('setter_timeout');
      else if (phase === 'asking') this.endRound('timeout');
      else this.advance();
    }, ms);
    if (phase !== 'setting') {
      this.deps.onNotify(this, 'game:update', { phase, roundIndex: r.index, phaseEndsAt: r.phaseEndsAt });
    }
  }

  private endRound(reason: RoundEndReason, opts: { advance?: boolean } = {}) {
    const r = this.currentRound;
    if (!r || r.phase === 'reveal') return; // never end the same round twice
    const setter = this.players.get(r.setterId);
    let setterPoints = 0;
    if (setter && r.answer !== null && COMPLETED_REASONS.includes(reason)) {
      setterPoints = SCORING.setterComplete;
      setter.score += setterPoints;
      setter.setterRounds += 1;
      this.deps.persistence.scoreAwarded({
        gameId: this.game!.id,
        roundId: r.id,
        playerId: setter.id,
        points: setterPoints,
        reason: 'setter_complete',
        at: this.now(),
      });
    }
    const nameOf = (id: string) => this.players.get(id)?.name ?? '（已離開）';
    r.summary = {
      index: r.index,
      setterId: r.setterId,
      setterName: nameOf(r.setterId),
      answer: r.answer,
      alternatives: [...r.alternatives],
      category: r.category,
      endReason: reason,
      correct: r.correct.map((c) => ({ ...c, name: nameOf(c.playerId) })),
      setterPoints,
      questionCount: r.questions.length,
      guessCount: r.guesses.length,
    };
    this.history.push(r.summary);
    this.deps.persistence.roundEnded({
      id: r.id,
      answer: r.answer,
      alternatives: r.alternatives,
      category: r.category,
      endReason: reason,
      endedAt: this.now(),
    });
    if (opts.advance === false) {
      r.phase = 'reveal';
      this.clearPhaseTimer();
    } else {
      this.setPhase(r, 'reveal', this.timing.revealMs);
    }
    this.deps.onNotify(this, 'round:end', { summary: r.summary });
    this.deps.onNotify(this, 'score:update', { scores: this.scoreList() });
    this.changed();
  }

  private advance() {
    const g = this.game;
    if (!g || this.status !== 'playing') return;
    this.beginRound(g.roundIndex + 1);
  }

  private endGame() {
    if (this.status !== 'playing') return;
    this.clearPhaseTimer();
    this.status = 'finished';
    const sorted = [...this.players.values()].sort(
      (a, b) => b.score - a.score || b.correctGuesses - a.correctGuesses || a.joinedAt - b.joinedAt,
    );
    let rank = 0;
    let prev: number | null = null;
    this.standings = sorted.map((p, i) => {
      if (p.score !== prev) rank = i + 1;
      prev = p.score;
      return {
        playerId: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        correctGuesses: p.correctGuesses,
        setterRounds: p.setterRounds,
        rank,
      };
    });
    for (const p of this.players.values()) p.ready = false;
    if (this.game) {
      this.game.round = null;
      this.deps.persistence.gameEnded({ id: this.game.id, endedAt: this.now(), standings: this.standings });
    }
    this.deps.persistence.roomStatus({ id: this.id, status: 'finished' });
    this.deps.onNotify(this, 'game:end', { standings: this.standings });
    // Offline players in a finished room are cleaned up like in the lobby.
    for (const p of this.players.values()) if (!p.online) this.scheduleOfflineHandling(p);
    this.changed();
  }

  private resetToLobby(notify = true) {
    this.clearPhaseTimer();
    this.status = 'lobby';
    this.game = null;
    this.history = [];
    this.standings = null;
    for (const p of this.players.values()) {
      p.score = 0;
      p.correctGuesses = 0;
      p.setterRounds = 0;
      p.ready = false;
      p.joinedMidGame = false;
    }
    this.deps.persistence.roomStatus({ id: this.id, status: 'lobby' });
    if (notify) {
      this.deps.onNotify(this, 'game:update', { phase: null, roundIndex: null, phaseEndsAt: null });
      this.changed();
    }
  }

  private checkAllCorrect() {
    const r = this.currentRound;
    if (!r || r.phase !== 'asking' || r.correct.length === 0) return;
    if (this.settings.endRule !== 'all_correct') return;
    const correctIds = new Set(r.correct.map((c) => c.playerId));
    const guessers = [...this.players.values()].filter((p) => p.id !== r.setterId && p.online);
    if (guessers.length > 0 && guessers.every((p) => correctIds.has(p.id))) {
      this.endRound('all_correct');
    }
  }

  private scheduleOfflineHandling(p: PlayerState) {
    if (this.status !== 'playing') {
      p.timers.push(
        setTimeout(() => {
          if (!this.destroyed && !p.online && this.players.get(p.id) === p) this.removePlayer(p.id);
        }, this.timing.lobbyGraceMs),
      );
    } else {
      const r = this.currentRound;
      if (r && r.setterId === p.id && r.phase !== 'reveal') this.scheduleSetterGrace(p);
    }
    if (this.hostId === p.id) {
      p.timers.push(
        setTimeout(() => {
          if (!this.destroyed && !p.online && this.hostId === p.id) {
            this.transferHost();
            this.changed();
          }
        }, this.timing.hostGraceMs),
      );
    }
  }

  private scheduleSetterGrace(p: PlayerState) {
    const r = this.currentRound!;
    p.timers.push(
      setTimeout(() => {
        if (this.destroyed || p.online || this.currentRound !== r || r.phase === 'reveal') return;
        this.endRound(r.phase === 'setting' ? 'setter_timeout' : 'setter_left');
      }, this.timing.setterGraceMs),
    );
  }

  private transferHost() {
    const candidates = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const next = candidates.find((p) => p.online && p.id !== this.hostId) ?? candidates.find((p) => p.id !== this.hostId);
    if (!next) return;
    const prevId = this.hostId;
    this.hostId = next.id;
    if (this.players.has(prevId)) this.deps.persistence.playerUpdated({ id: prevId, isHost: false });
    this.deps.persistence.playerUpdated({ id: next.id, isHost: true });
    this.deps.onNotify(this, 'room:host', { playerId: next.id, name: next.name });
  }

  private startEmptyTimer() {
    this.cancelEmptyTimer();
    this.emptyTimer = setTimeout(() => {
      if (this.onlineCount === 0 && !this.destroyed) {
        this.destroy();
        this.deps.onEmpty(this);
      }
    }, this.timing.emptyRoomMs);
  }

  private cancelEmptyTimer() {
    if (this.emptyTimer) clearTimeout(this.emptyTimer);
    this.emptyTimer = null;
  }

  private clearPhaseTimer() {
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
  }

  private clearPlayerTimers(p: PlayerState) {
    for (const t of p.timers) clearTimeout(t);
    p.timers = [];
  }

  private scoreList() {
    return [...this.players.values()].map((p) => ({ playerId: p.id, score: p.score }));
  }

  private changed() {
    if (!this.destroyed) this.deps.onChange(this);
  }

  private mustPlayer(id: string): PlayerState {
    const p = this.players.get(id);
    if (!p) throw E.notInRoom();
    return p;
  }

  private mustHost(id: string) {
    this.mustPlayer(id);
    if (this.hostId !== id) throw E.notHost();
  }

  private mustRound(): RoundState {
    if (this.status !== 'playing' || !this.game?.round) throw E.notPlaying();
    return this.game.round;
  }

  private cleanName(raw: string): string {
    const name = sanitizeText(raw, LIMITS.nameMax);
    return name || '玩家';
  }

  private uniqueName(name: string, selfId?: string): string {
    const taken = new Set([...this.players.values()].filter((p) => p.id !== selfId).map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) {
      const suffix = ` ${i}`;
      const candidate = Array.from(name).slice(0, LIMITS.nameMax - suffix.length).join('') + suffix;
      if (!taken.has(candidate)) return candidate;
    }
  }
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
