import { newId } from "./id";
import { categories, independentThresholds, missionDifficulties, opposedThresholds, rouletteDeckKey, type Game, type Metric } from './catalog';
import { voteLeaders } from './votes';
import { customHistoryKey, rouletteDefaults, type Blackjack, type Config, type Mission, type Player, type Prediction, type Roulette, type Session, type Store, type Unit, type Wolf } from './model';

export function normalizeNumericInput(value: string) {
  return value.replace(/[０-９．]/g,char=>String.fromCharCode(char.charCodeAt(0)-0xfee0));
}

export function readNumericInput(value: string, digits?: number) {
  const text = normalizeNumericInput(value).trim();
  if (!text) return {error:'empty'} as const;
  const match = (digits===undefined ? /^(-?)(\d+)$/ : /^(-?)(\d+)(?:\.(\d+))?$/).exec(text);
  if (!match) return {error:'format'} as const;
  const [,sign,whole,fraction=''] = match;
  const number = Number(whole);
  if (sign || !Number.isSafeInteger(number)) return {error:'range'} as const;
  if (digits===undefined) return {amount:number};
  if (number>100 || (number===100 && /[1-9]/.test(fraction))) return {error:'range'} as const;
  if (whole.length>3) return {error:'format'} as const;
  if (fraction.length>digits) return {error:'precision'} as const;
  return {amount:number*1000+Number(fraction.padEnd(3,'0'))};
}

export function parseScore(value: string, digits = 3): number | null {
  return readNumericInput(value,digits).amount ?? null;
}

export function parseInteger(value: string): number | null {
  return readNumericInput(value).amount ?? null;
}

export function formatScore(amount: number, digits = 3) {
  const fraction = String(amount % 1000).padStart(3,'0').slice(0,digits);
  return Math.floor(amount / 1000) + (digits ? '.' + fraction : '');
}

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function group(players: Player[], teamCount: number, random = Math.random): Unit[] {
  if (!teamCount) return players.map(player => ({id:player.id,name:player.name,members:[player.id]}));
  if (teamCount < 2 || teamCount > players.length) return [];
  const teams = Array.from({length:teamCount}, (_, index): Unit => ({id:`team-${index}`,name:`チーム ${index+1}`,members:[]}));
  shuffle(players, random).forEach((player, index) => teams[index % teamCount].members.push(player.id));
  return teams;
}

export function defaultWolves(count: number) {
  if (count <= 5) return 1;
  if (count <= 8) return 2;
  if (count <= 10) return 3;
  return Math.round(count / 3);
}
export const maxWolves = (count: number) => Math.max(1, Math.floor((count-1)/2));

const independentWeights = {gte:4,lte:4,range:2} as const;
type IndependentCondition = keyof typeof independentWeights;
type IndependentMission = Mission & {condition:IndependentCondition};

function sampleWeighted<T>(choices: readonly {value:T;weight:number}[], random: () => number): T {
  let remaining = random() * choices.reduce((total,choice)=>total+choice.weight,0);
  for (const {value,weight} of choices) {
    if (remaining < weight) return value;
    remaining -= weight;
  }
  throw new Error('No weighted mission choice');
}

function independentInterval(mission: IndependentMission, max: number): readonly [number,number] {
  switch (mission.condition) {
    case 'gte': return [mission.threshold,max];
    case 'lte': return [0,mission.threshold];
    case 'range': return [mission.threshold,mission.upper];
  }
}

function singleMetricPair(choices: readonly {value:IndependentMission;weight:number}[], random: () => number) {
  const max = choices[0].value.metric === 'score' ? 100_000 : Number.MAX_SAFE_INTEGER;
  const pairs = choices.flatMap((first,index)=>choices.slice(index+1).flatMap(second=>{
    const [left,right] = [independentInterval(first.value,max),independentInterval(second.value,max)]
      .sort(([a],[b])=>a-b);
    const identical = left[0]===right[0] && left[1]===right[1];
    // Scores are stored in thousandths and counts are integers. Adjacent intervals can be complements.
    const complementary = left[0]===0 && right[1]===max && left[1]+1===right[0];
    return identical || complementary ? [] : [{value:[first.value,second.value] as const,weight:first.weight*second.weight}];
  }));
  return sampleWeighted(pairs,random);
}

export function makeMissions(config: Config, random = Math.random): Wolf['missions'] {
  const choose = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const enabled = [...new Set(config.metrics)];
  const assign = (first: Mission, second: Mission) =>
    random() < 0.5 ? {citizen:first,wolf:second} : {citizen:second,wolf:first};
  if (random() < 0.5) {
    const metric = choose(enabled);
    const threshold = choose(opposedThresholds[metric]);
    return assign({metric,condition:'gte',threshold,upper:threshold},{metric,condition:'lt',threshold,upper:threshold});
  }
  const difficulty = config.difficulty === 'RANDOM' ? choose(missionDifficulties) : config.difficulty;
  const table = independentThresholds[difficulty];
  const choicesFor = (metric: Metric): {value:IndependentMission;weight:number}[] => {
    const [lower,upper] = table.range[metric];
    return [
      {value:{metric,condition:'gte',threshold:table.gte[metric],upper:table.gte[metric]},weight:independentWeights.gte},
      {value:{metric,condition:'lte',threshold:table.lte[metric],upper:table.lte[metric]},weight:independentWeights.lte},
      {value:{metric,condition:'range',threshold:lower,upper},weight:independentWeights.range},
    ];
  };
  if (enabled.length===1) return assign(...singleMetricPair(choicesFor(enabled[0]),random));

  const citizen = choose(enabled);
  const wolf = choose(enabled.filter(metric=>metric!==citizen));
  return {citizen:sampleWeighted(choicesFor(citizen),random),wolf:sampleWeighted(choicesFor(wolf),random)};
}

export function missionMet(mission: Mission, value: number) {
  switch (mission.condition) {
    case 'gte': return value >= mission.threshold;
    case 'lte': return value <= mission.threshold;
    case 'lt': return value < mission.threshold;
    case 'eq': return value === mission.threshold;
    case 'range': return value >= mission.threshold && value <= mission.upper;
  }
}

export function startGame(kind: Game, units: Unit[], participants: string[], config: Config, priorRoulette = rouletteDefaults): Session {
  const base = {id:newId(),units,participants,config,round:1,credited:false};
  const song = {roulette:{...priorRoulette,drawn:{},drawnCategories:{},used:{}},singer:'',scoreInput:''};
  if (kind === 'blackjack') return {...base,...song,kind,phase:'songs',turn:0,scores:[],cursor:0,voters:[],decisions:{},winners:[],
    standings:units.map(unit => ({id:unit.id,total:0,songs:0,status:'HIT'}))};
  if (kind === 'prediction') return {...base,...song,kind,phase:'song',turn:0,included:false,cursor:0,voters:[],guesses:{},actual:0};
  return {...base,kind,phase:'roles',wolves:shuffle(participants).slice(0,config.wolfCount),missions:makeMissions(config),
    cursor:0,values:{},deadline:null,ballots:[],candidates:[],executed:[]};
}

export function rouletteKey(game: Blackjack | Prediction) {
  return game.kind === 'prediction' || game.roulette.mode === 'round' ? String(game.round) : `${game.round}:${game.turn}`;
}

export function draw(roulette: Roulette, key: string, random = Math.random): Roulette {
  if (!roulette.enabled || roulette.drawn[key] || !Object.hasOwn(categories,roulette.category)) return roulette;
  const candidates = [...new Set(roulette.category === 'カスタム' ? roulette.custom : categories[roulette.category])];
  if (!candidates.length) return roulette;
  const deck = roulette.category===customHistoryKey ? customHistoryKey : rouletteDeckKey(roulette.category,candidates);
  const used = roulette.used[deck] || [];
  const remaining = candidates.filter(value => !used.includes(value));
  const pool = remaining.length ? remaining : candidates;
  const value = pool[Math.floor(random() * pool.length)];
  return {...roulette,drawn:{...roulette.drawn,[key]:value},drawnCategories:{...roulette.drawnCategories,[key]:roulette.category},used:{...roulette.used,[deck]:[...(remaining.length ? used : []),value]}};
}

export const target = (game: Blackjack) => game.config.targetMode ? game.config.target : 21;
export const active = (game: Blackjack) => game.standings.filter(row => row.status === 'HIT');

export function tallyBlackjack(game: Blackjack): Blackjack['standings'] {
  const order = active(game).map(row => row.id);
  return game.standings.map(row => {
    if (row.status !== 'HIT') return row;
    const value = parseScore(game.scores[order.indexOf(row.id)] ?? '');
    if (value === null) throw new Error('Invalid blackjack score');
    const total = row.total + (game.config.targetMode ? value : Math.floor(value / 1000) % 10);
    return {...row,total,songs:row.songs+1,status:total > target(game) ? 'BUST' : total === target(game) ? 'STAND' : 'HIT'};
  });
}

export function beginDecisions(game: Blackjack): Blackjack {
  const standings = tallyBlackjack(game);
  const voters = standings.filter(row => row.status === 'HIT').map(row => row.id);
  return {...game,standings,voters,cursor:0,phase:voters.length ? 'decide' : 'reveal'};
}

export function decide(game: Blackjack, choice: 'HIT' | 'STAND'): Blackjack {
  const voter = game.voters[game.cursor];
  const row = game.standings.find(row => row.id === voter);
  if (!row || (choice === 'STAND' && row.songs < game.config.minSongs)) return game;
  const decisions = {...game.decisions,[voter]:choice};
  const cursor = game.cursor + 1;
  if (cursor < game.voters.length) return {...game,decisions,cursor};
  return {...game,decisions,cursor,phase:'reveal',
    standings:game.standings.map(row => decisions[row.id] ? {...row,status:decisions[row.id]} : row)};
}

export function finishBlackjack(game: Blackjack): Blackjack {
  const contenders = game.standings.filter(row => row.status !== 'BUST');
  const singing = active(game);
  const best = Math.max(...contenders.map(row => row.total));
  const winners = contenders.filter(row => row.total === best).map(row => row.id);
  const loneLead = singing.length === 1 && game.standings.length > 1 && singing[0].songs >= game.config.minSongs
    && winners.length === 1 && winners[0] === singing[0].id;
  if (!singing.length || loneLead) return {...game,phase:'result',winners};
  return {...game,phase:'songs',round:game.round+1,scores:[],scoreInput:'',turn:0,singer:'',decisions:{},voters:[],cursor:0,
    roulette:{...game.roulette,drawn:{},drawnCategories:{}}};
}

export function openPrediction(game: Prediction, included: boolean): Prediction {
  const voters = game.units.filter((_, index) => included || index !== game.turn).map(unit => unit.id);
  return {...game,included,voters,cursor:0,phase:voters.length ? 'predict' : 'score'};
}

export function predict(game: Prediction, guess: number): Prediction {
  const cursor = game.cursor + 1;
  return {...game,cursor,guesses:{...game.guesses,[game.voters[game.cursor]]:guess},
    phase:cursor === game.voters.length ? 'score' : 'predict'};
}

export function predictionRanking(game: Prediction) {
  return Object.entries(game.guesses).map(([id,guess]) => ({id,guess,error:Math.abs(guess-game.actual)})).sort((a,b) => a.error-b.error);
}

export function nextPrediction(game: Prediction): Prediction {
  return {...game,phase:'song',round:game.round+1,turn:(game.turn+1)%game.units.length,
    roulette:{...game.roulette,drawn:{},drawnCategories:{}},singer:'',scoreInput:'',voters:[],included:false,cursor:0,guesses:{},actual:0,credited:false};
}

export function voteOptions(game: Wolf) {
  const candidates = game.phase === 'runoff' ? game.candidates : game.participants;
  return candidates.filter(id => id !== game.participants[game.cursor]);
}

export function vote(game: Wolf, candidate: string | null): Wolf {
  const options = voteOptions(game);
  if (candidate === null ? options.length !== 0 : !options.includes(candidate)) return game;
  const round = game.phase === 'runoff' ? 1 : 0;
  const current = [...(game.ballots[round] || []),candidate];
  const ballots = round ? [game.ballots[0],current] : [current];
  const cursor = game.cursor+1;
  if (cursor < game.participants.length) return {...game,cursor,ballots};
  const leaders = voteLeaders(current);
  if (!round && leaders.length > 1) return {...game,phase:'runoff',cursor:0,ballots,candidates:leaders};
  return {...game,phase:'result',cursor,ballots,executed:leaders};
}

export function wolfResults(game: Wolf) {
  const caught = game.executed.some(id => game.wolves.includes(id));
  const reached = (mission: Mission) => {
    const value = game.values[mission.metric] ?? '';
    const parsed = mission.metric === 'score' ? parseScore(value) : parseInteger(value);
    return parsed !== null && missionMet(mission,parsed);
  };
  return {caught,citizen:reached(game.missions.citizen),wolf:reached(game.missions.wolf)};
}

export function resultPoints(game: Session): Record<string,number> {
  if (game.phase !== 'result') return {};
  if (game.kind === 'wolf') {
    const result = wolfResults(game);
    return Object.fromEntries(game.participants.map(id => {
      const wolf = game.wolves.includes(id);
      return [id,(result[wolf ? 'wolf' : 'citizen'] ? 3 : 0) + (wolf !== result.caught ? 3 : 0)];
    }));
  }
  const ranking = game.kind === 'prediction' ? predictionRanking(game) : [];
  return Object.fromEntries(game.units.flatMap((unit,index) => {
    let points = 0;
    if (game.kind === 'blackjack') points = game.winners.includes(unit.id) ? 10 : 0;
    else if (ranking.some(row => row.id === unit.id && row.error === ranking[0].error)) points = 3;
    else if (game.included && index === game.turn) points = -3;
    return unit.members.map(id => [id,points]);
  }));
}

export function saveGame(store: Store, game: Session): Store {
  const resultId = `${game.id}:${game.round}`;
  if (game.phase !== 'result' || game.applied === resultId) return {...store,game};
  const points = store.points ? resultPoints(game) : {};
  return {...store,
    players:store.players.map(player => ({...player,points:player.points+(points[player.id] || 0)})),
    game:{...game,applied:resultId,credited:store.points}};
}
