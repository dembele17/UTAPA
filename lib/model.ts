import { z } from 'zod';
import { categories, categoryNames, difficulties, games, metrics } from './catalog';
import { voteLeaders } from './votes';

export const maxTimerMinutes = 60;
export const maxCustomCandidates = 100;
export const maxCustomInputLength = 10_000;
export const customHistoryKey = 'カスタム';
const legacyCustomPrefix = `[${JSON.stringify(customHistoryKey)},`;

const id = z.string().min(1);
const natural = z.int().nonnegative();
const score = natural.max(100_000);
const input = z.string().max(32);
const ids = z.array(id);
const unit = z.object({ id, name: z.string().min(1), members: ids.min(1) });
const roulette = z.object({
  enabled: z.boolean(), mode: z.enum(['singer','round']), category: z.enum(categoryNames),
  custom: z.array(z.string().min(1)).max(maxCustomCandidates),
  drawn: z.record(z.string(), z.string().min(1)),
  used: z.record(z.string(), z.array(z.string())),
});
const config = z.object({
  team: z.boolean(), teamCount: natural.min(2), rotation: z.boolean(),
  targetMode: z.boolean(), target: natural.min(1), minSongs: natural.min(1),
  wolfCount: natural.min(1), metrics: z.array(z.enum(metrics)).min(1),
  difficulty: z.enum(difficulties), timer: z.boolean(), timerMinutes: natural.min(1).max(maxTimerMinutes),
});
const mission = z.object({
  metric: z.enum(metrics), condition: z.enum(['gte','lte','lt','eq','range']),
  threshold: natural, upper: natural,
});
const base = { id, participants: ids.min(1), units: z.array(unit).min(1), config, round: natural.min(1), applied: z.string().optional(), credited: z.boolean() };
const song = { roulette, singer: z.string(), scoreInput: input };
const blackjack = z.object({
  ...base, ...song, kind: z.literal('blackjack'),
  phase: z.enum(['songs','totals','decide','reveal','result']),
  turn: natural, voters: ids, cursor: natural,
  scores: z.array(input),
  standings: z.array(z.object({ id, total: natural, songs: natural, status: z.enum(['HIT','STAND','BUST']) })),
  decisions: z.record(z.string(), z.enum(['HIT','STAND'])), winners: ids,
});
const prediction = z.object({
  ...base, ...song, kind: z.literal('prediction'),
  phase: z.enum(['song','predict','score','result']),
  turn: natural, included: z.boolean(), voters: ids, cursor: natural,
  guesses: z.record(z.string(), score), actual: score,
});
const wolf = z.object({
  ...base, kind: z.literal('wolf'), phase: z.enum(['roles','sing','discussion','vote','runoff','result']),
  wolves: ids, missions: z.object({ citizen: mission, wolf: mission }),
  cursor: natural, values: z.partialRecord(z.enum(metrics), input),
  deadline: natural.nullable(), ballots: z.array(z.array(id.nullable())),
  candidates: ids, executed: ids,
});

export const playerSchema = z.object({ id, name: z.string().min(1).max(30), points: z.int() });
export const sessionSchema = z.discriminatedUnion('kind', [blackjack,prediction,wolf]);
export const storeSchema = z.object({
  version: z.literal(1), revision: z.string(),
  players: z.array(playerSchema), points: z.boolean(), sound: z.boolean(), motion: z.boolean(),
  tutorials: z.array(z.enum(games)), game: sessionSchema.nullable(),
});
export type Player = z.infer<typeof playerSchema>;
export type Unit = z.infer<typeof unit>;
export type Config = z.infer<typeof config>;
export type Roulette = z.infer<typeof roulette>;
export type Mission = z.infer<typeof mission>;
export type Blackjack = z.infer<typeof blackjack>;
export type Prediction = z.infer<typeof prediction>;
export type Wolf = z.infer<typeof wolf>;
export type Session = z.infer<typeof sessionSchema>;
export type Store = z.infer<typeof storeSchema>;

export const defaults: Config = {
  team:false,teamCount:2,rotation:true,targetMode:false,target:250_000,minSongs:1,
  wolfCount:1,metrics:[...metrics],difficulty:'NORMAL',timer:true,timerMinutes:3,
};
export const rouletteDefaults: Roulette = {enabled:false,mode:'singer',category:'年代',custom:[],drawn:{},used:{}};
export const initial: Store = {version:1,revision:'',players:[],points:true,sound:false,motion:true,tutorials:[],game:null};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function decode(raw: string | null): Store {
  if (raw === null) return initial;
  const data: unknown = JSON.parse(raw);
  if (isRecord(data) && data.version === 1 && isRecord(data.game) && data.game.kind === 'wolf') {
    const config = data.game.config;
    if (isRecord(config) && config.timer === false && typeof config.timerMinutes === 'number'
      && Number.isSafeInteger(config.timerMinutes) && config.timerMinutes > maxTimerMinutes) {
      config.timerMinutes = defaults.timerMinutes;
    }
  }
  const store = validateStore(data);
  if (store.game && 'roulette' in store.game) {
    const roulette = store.game.roulette;
    const used = Object.fromEntries(Object.entries(roulette.used).filter(([key])=>!key.startsWith(legacyCustomPrefix)));
    const legacyKey = JSON.stringify([customHistoryKey,[...new Set(roulette.custom)].sort()]);
    const legacy = roulette.used[legacyKey];
    if (!Object.hasOwn(used,customHistoryKey) && legacy) used[customHistoryKey]=legacy;
    roulette.used=used;
  }
  return store;
}

export function encode(store: Store): string {
  const raw = JSON.stringify(store);
  validateStore(JSON.parse(raw));
  return raw;
}

function validateStore(data: unknown): Store {
  const store = storeSchema.parse(data);
  const distinct = (keys: string[]) => new Set(keys).size === keys.length;
  const game = store.game;
  const names = store.players.map(player => player.id);
  if (!distinct(names)) throw new Error('Duplicate player');
  if (game) {
    const unitIds = game.units.map(unit => unit.id);
    const members = game.units.flatMap(unit => unit.members);
    if (!distinct(unitIds) || !distinct(members) || !distinct(game.participants)
      || members.length !== game.participants.length
      || game.participants.some(id => !names.includes(id) || !members.includes(id))) throw new Error('Invalid roster');
    if (game.kind === 'wolf') {
      if (game.units.length !== members.length || game.wolves.length < 1 || game.wolves.length * 2 >= members.length
        || !distinct(game.wolves) || game.wolves.some(id => !members.includes(id))
        || game.candidates.some(id => !members.includes(id))
        || (['roles','vote','runoff'].includes(game.phase) && game.cursor >= members.length)
        || !distinct(game.config.metrics) || game.ballots.length > 2) throw new Error('Invalid wolf state');
      if (game.phase==='runoff') validateRunoff(game);
    } else {
      if (!Object.hasOwn(categories, game.roulette.category)
        || game.voters.some(id => !unitIds.includes(id))
        || (['decide','predict'].includes(game.phase) && game.cursor >= game.voters.length)
        || (game.singer && !members.includes(game.singer))) throw new Error('Invalid singing state');
      if (game.kind === 'prediction' && game.turn >= game.units.length) throw new Error('Invalid singer index');
      if (game.kind === 'blackjack') {
        const singers = game.standings.filter(row=>row.status==='HIT').length;
        if (game.standings.length !== game.units.length
          || !distinct(game.standings.map(row=>row.id))
          || game.standings.some(row=>!unitIds.includes(row.id))
          || (game.phase==='songs' && game.turn>=singers)
          || (game.phase==='totals' && game.scores.length!==singers)) throw new Error('Invalid round');
      }
    }
  }
  return store;
}

function validateRunoff(game: Wolf) {
  const [first, runoff=[]] = game.ballots;
  const validVote = (vote:string | null, index:number, options:string[]) =>
    vote!==null && vote!==game.participants[index] && options.includes(vote);
  if (!first || first.length!==game.participants.length
    || !first.every((vote,index)=>validVote(vote,index,game.participants))) throw new Error('Invalid first ballot');
  const leaders = voteLeaders(first);
  const candidates = new Set(game.candidates);
  if (leaders.length<2 || candidates.size!==game.candidates.length || leaders.length!==candidates.size
    || !leaders.every(id=>candidates.has(id))) throw new Error('Invalid runoff candidates');
  if (runoff.length!==game.cursor || !runoff.every((vote,index)=>validVote(vote,index,game.candidates))) {
    throw new Error('Invalid runoff ballot');
  }
}
