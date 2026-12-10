import assert from 'node:assert/strict';
import test from 'node:test';
import { categories, categoryNames, rouletteDeckKey, titleInitialHint } from '../lib/catalog';
import { decode, defaults, encode, initial, rouletteDefaults, type Blackjack, type Prediction, type Roulette, type Wolf } from '../lib/model';
import { playerLabels } from '../lib/player-labels';
import { beginDecisions, decide, defaultWolves, draw, finishBlackjack, group, nextPrediction,
  openPrediction, parseInteger, parseScore, predict, predictionRanking, readNumericInput, resultPoints, saveGame, startGame, vote, voteOptions } from '../lib/rules';

const players = ['a','b','c','d'].map(id=>({id,name:id,points:0}));
const participants = players.map(p=>p.id);
const units = group(players,0);

test('score validation and thousandths arithmetic',()=>{
  assert.equal(parseScore('87.352'),87352);
  assert.equal(parseScore('0'),0);
  assert.equal(parseScore('100.000'),100000);
  for (const invalid of ['', '87.1234','-1','100.001','1e2','15.']) assert.equal(parseScore(invalid),null);
  assert.equal(parseScore('87.35',1),null);
  assert.equal(parseScore('87.3',1),87300);
  assert.equal(parseInteger('0'),0);
  assert.equal(parseInteger('2.1'),null);
  assert.equal(parseInteger('-2'),null);
});

test('teams are balanced and impossible team counts are rejected',()=>{
  assert.deepEqual(group(players,3,()=>0).map(unit=>unit.members.length),[2,1,1]);
  assert.deepEqual(group(players,5),[]);
  assert.equal(new Set(group(players,2).flatMap(unit=>unit.members)).size,4);
});

test('roulette no duplicates within a deck and a locked draw survives toggles and category changes',()=>{
  let wheel = {...rouletteDefaults,enabled:true};
  for (let turn=0;turn<5;turn++) wheel=draw(wheel,String(turn),()=>0);
  assert.equal(new Set(Object.values(wheel.drawn)).size,5);
  const first = wheel.drawn['0'];
  assert.equal(draw({...wheel,enabled:false},'0').drawn['0'],first);
  assert.equal(draw({...wheel,category:'テーマ'},'0').drawn['0'],first);
  assert.equal(draw(wheel,'5',()=>0).drawn['5'],first);
  const custom = {...rouletteDefaults,enabled:true,category:'カスタム' as const,custom:['A','B']};
  const firstDraw=draw(custom,'0',()=>0);
  assert.equal(draw({...firstDraw,custom:['B','A']},'1',()=>0).drawn['1'],'B');
});

test('classic totals, mandatory songs, exact match, ties, and all bust',()=>{
  const game = startGame('blackjack',units.slice(0,2),participants.slice(0,2),{...defaults,minSongs:2}) as Blackjack;
  let round = beginDecisions({...game,scores:['87.352','97.001']});
  assert.equal(round.standings[0].total,7);
  assert.equal(decide(round,'STAND'),round);
  round=finishBlackjack(decide(decide(round,'HIT'),'HIT'));
  round=beginDecisions({...round,scores:['97.000','97.000']});
  round=finishBlackjack(decide(decide(round,'HIT'),'HIT'));
  const exact=finishBlackjack(beginDecisions({...round,scores:['97','87']}));
  assert.deepEqual(exact.winners,['a','b']);
  assert.equal(exact.standings[0].status,'STAND');
  const bust=finishBlackjack(beginDecisions({...round,scores:['98','99']}));
  assert.equal(bust.phase,'result');
  assert.deepEqual(bust.winners,[]);
});

test('target uses actual scores, and a lone HIT behind STAND keeps singing',()=>{
  const game = startGame('blackjack',units.slice(0,2),participants.slice(0,2),{...defaults,targetMode:true,target:150_001}) as Blackjack;
  const standings=beginDecisions({...game,scores:['50.001','70.001']});
  const next=finishBlackjack(decide(decide(standings,'HIT'),'STAND'));
  assert.equal(next.phase,'songs');
  const exact=finishBlackjack(beginDecisions({...next,scores:['100.000']}));
  assert.equal(exact.standings[0].total,150_001);
  assert.deepEqual(exact.winners,['a']);
});

test('prediction awards tied teams in full, deducts only losing singing team, and wraps singers',()=>{
  const teams=group(players,2,()=>0.99);
  const game=startGame('prediction',teams,participants,{...defaults,team:true}) as Prediction;
  const guesses=predict(predict(openPrediction(game,true),80000),80100);
  const tie={...guesses,phase:'result' as const, actual:80050};
  assert.deepEqual(predictionRanking(tie).map(row=>row.error),[50,50]);
  assert.deepEqual(resultPoints(tie),{a:3,b:3,c:3,d:3});
  assert.deepEqual(resultPoints({...tie,actual:80100}),{a:-3,b:3,c:-3,d:3});
  assert.deepEqual(resultPoints({...tie,actual:80100,included:false}),{a:0,b:3,c:0,d:3});
  assert.equal(nextPrediction({...tie,turn:1}).turn,0);
});

test('result writes points once, including after reload, and consumes a points-off result',()=>{
  const game=startGame('prediction',units,participants,defaults) as Prediction;
  const result={...game,phase:'result' as const,actual:80_000,guesses:{a:80_000}};
  const persisted=decode(JSON.stringify(saveGame({...initial,players},result)));
  assert.equal(persisted.players[0].points,3);
  assert.equal(saveGame(persisted,persisted.game!).players[0].points,3);
  const off=saveGame({...initial,players,points:false},result);
  assert.equal(saveGame({...off,points:true},off.game!).players[0].points,0);
  assert.equal(off.game!.credited,false);
});

test('wolf count defaults',()=>{
  assert.deepEqual([3,5,6,8,9,10,11,13].map(defaultWolves),[1,1,2,2,3,3,4,4]);
});

test('wolf votes exclude self, repeat ties execute all leaders, and mission points are independent',()=>{
  let game=startGame('wolf',units.slice(0,3),participants.slice(0,3),defaults) as Wolf;
  game={...game,phase:'vote',wolves:['a'],values:{score:'85'},missions:{
    citizen:{metric:'score',condition:'gte',threshold:85000,upper:85000},
    wolf:{metric:'score',condition:'lte',threshold:85000,upper:85000},
  }};
  assert.deepEqual(voteOptions(game),['b','c']);
  assert.equal(vote(game,'a'),game);
  game=vote(vote(vote(game,'b'),'c'),'a');
  assert.equal(game.phase,'runoff');
  game=vote(vote(vote(game,'b'),'c'),'a');
  assert.equal(game.phase,'result');
  assert.deepEqual(new Set(game.executed),new Set(['a','b','c']));
  assert.deepEqual(resultPoints(game),{a:3,b:6,c:6});
  assert.deepEqual(resultPoints({...game,executed:['b']}),{a:6,b:3,c:3});
  const abstention={...game,phase:'runoff' as const,cursor:0,candidates:['a'],ballots:[['b','a','a']]};
  assert.deepEqual(voteOptions(abstention),[]);
  assert.equal(vote(abstention,null).ballots[1][0],null);
});

test('storage rejects malformed data, unsupported versions, and missing participants',()=>{
  assert.throws(()=>decode('not json'));
  assert.throws(()=>decode(JSON.stringify({...initial,version:99})));
  assert.throws(()=>decode(JSON.stringify({...initial,game:startGame('wolf',units,participants,defaults)})));
  assert.equal(decode(null).game,null);
});

test('only legacy wolf timer-off saves over 60 minutes are recovered',()=>{
  const wolf=startGame('wolf',units,participants,{...defaults,timer:false}) as Wolf;
  const stored={...initial,revision:'legacy',players:players.map((p,i)=>({...p,points:i===0 ? 10 : 0})),
    game:{...wolf,cursor:1,config:{...wolf.config,timerMinutes:61}},sound:true};
  assert.throws(()=>encode(stored));
  const recovered=decode(JSON.stringify(stored));
  assert.deepEqual(recovered,{...stored,game:{...stored.game,config:{...stored.game.config,timerMinutes:3}}});
  assert.deepEqual(decode(encode(recovered)),recovered);

  const result={...stored.game,phase:'result' as const,applied:`${wolf.id}:1`,credited:true};
  const loadedResult=decode(JSON.stringify({...stored,game:result}));
  assert.equal(loadedResult.game?.applied,result.applied);
  assert.deepEqual(saveGame(loadedResult,loadedResult.game!).players,stored.players);

  for (const config of [
    {...wolf.config,timer:true,timerMinutes:61},
    {...wolf.config,timerMinutes:0},
    {...wolf.config,timerMinutes:61.5},
    {...wolf.config,timerMinutes:'61'},
  ]) assert.throws(()=>decode(JSON.stringify({...stored,game:{...stored.game,config}})));
  const blackjack=startGame('blackjack',units,participants,{...wolf.config,timerMinutes:61});
  assert.throws(()=>decode(JSON.stringify({...stored,game:blackjack})));
  assert.throws(()=>decode(JSON.stringify({...stored,players:stored.players.slice(1)})));
  assert.throws(()=>decode(JSON.stringify({...stored,version:2})));
});

test('entry feedback distinguishes format, precision and range and normalizes full-width numerals only',()=>{
  assert.equal(readNumericInput('',3).error,'empty');
  assert.equal(readNumericInput('abc',3).error,'format');
  assert.equal(readNumericInput('90.1234',3).error,'precision');
  assert.equal(readNumericInput('100.001',3).error,'range');
  assert.equal(readNumericInput('79.91',1).error,'precision');
  assert.equal(readNumericInput('1.5').error,'format');
  assert.equal(readNumericInput('-1').error,'range');
  assert.equal(parseScore('８７．３５２'),87352);
  assert.equal(parseInteger('１０'),10);
  assert.equal(parseScore('８７・３５２'),null);
  assert.equal(parseInteger('９００７１９９２５４７４０９９２'),null);
});

test('player display numbers follow registration order without colliding with literal names',()=>{
  const roster=[
    {id:'a',name:'QA-A',points:0},
    {id:'b',name:'QA-A',points:10},
    {id:'literal',name:'QA-A（1）',points:-3},
    {id:'d',name:'QA-B',points:3},
  ];
  assert.deepEqual([...playerLabels(roster)], [
    ['a','QA-A（2）'],['b','QA-A（3）'],['literal','QA-A（1）'],['d','QA-B'],
  ]);
  assert.equal(roster[0].name,'QA-A');
  assert.equal(roster[1].points,10);
});

test('totals rejects missing scores in both storage directions but tolerates invalid drafts',()=>{
  const game={...startGame('blackjack',units,participants,defaults) as Blackjack,phase:'totals' as const};
  const invalid={...initial,players,game};
  assert.throws(()=>decode(JSON.stringify(invalid)),/Invalid round/);
  assert.throws(()=>encode(invalid),/Invalid round/);
  for (const scores of [['87','89','90','91'],['87','xx','90','91']]) {
    const store={...invalid,game:{...game,scores}};
    assert.deepEqual(decode(encode(store)),store);
  }
});

test('first ballot round-trips with zero, one, and all but the last vote',()=>{
  const game={...startGame('wolf',units.slice(0,3),participants.slice(0,3),defaults) as Wolf,phase:'vote' as const};
  const one=vote(game,'b');
  for (const current of [game,one,vote(one,'a')]) {
    const store={...initial,players,game:current};
    assert.deepEqual(decode(JSON.stringify(store)),store);
    assert.deepEqual(JSON.parse(encode(store)),store);
  }
});

test('first ballot rejects inconsistent progress and invalid votes in both storage directions',()=>{
  const game={...startGame('wolf',units.slice(0,3),participants.slice(0,3),defaults) as Wolf,phase:'vote' as const,cursor:1};
  const invalidBallots: [string,Wolf['ballots']][] = [
    ['missing',[]],
    ['too many',[['b','a']]],
    ['second round',[['b'],['a']]],
    ['empty second round',[['b'],[]]],
    ['own vote',[['a']]],
    ['registered non-participant',[['d']]],
    ['unknown ID',[['missing']]],
    ['abstention',[[null]]],
  ];
  for (const [reason,ballots] of invalidBallots) {
    const store={...initial,players,game:{...game,ballots}};
    assert.throws(()=>decode(JSON.stringify(store)),/Invalid first ballot/,reason);
    assert.throws(()=>encode(store),/Invalid first ballot/,reason);
  }
  const missingSecond={...initial,players,game:{...game,cursor:2,ballots:[['b']]}};
  assert.throws(()=>decode(JSON.stringify(missingSecond)));
  assert.throws(()=>encode(missingSecond));
});

test('runoff accepts a real version 1 in-progress ballot and rejects invalid candidates, votes and cursor',()=>{
  const game={...startGame('wolf',units.slice(0,3),participants.slice(0,3),defaults) as Wolf,phase:'vote' as const};
  const runoff=vote(vote(vote(vote(game,'b'),'c'),'a'),'b');
  const store={...initial,players,game:runoff};
  assert.equal(runoff.phase,'runoff');
  assert.deepEqual(decode(encode(store)),store);
  for (const invalid of [
    {...runoff,ballots:[],candidates:[]},
    {...runoff,ballots:[['a','c','b'],['b']]},
    {...runoff,ballots:[['b',null,'a'],['b']]},
    {...runoff,ballots:[['b','c','a'],['a']]},
    {...runoff,ballots:[['b','c','a'],[null]]},
    {...runoff,candidates:['a','a','b']},
    {...runoff,candidates:['a','b','d']},
    {...runoff,candidates:['a']},
    {...runoff,cursor:0},
    {...runoff,cursor:2},
  ]) {
    assert.throws(()=>decode(JSON.stringify({...store,game:invalid})));
    assert.throws(()=>encode({...store,game:invalid}));
  }
});

test('custom roulette retains a cycle through additions, deletions, reordering and empty lists',()=>{
  let wheel: Roulette={...rouletteDefaults,enabled:true,category:'カスタム' as const,custom:['A','B']};
  wheel=draw(wheel,'1',()=>0);
  assert.equal(wheel.drawn['1'],'A');
  const empty={...wheel,custom:[]};
  assert.equal(draw(empty,'2',()=>0),empty);
  wheel=draw({...wheel,custom:['B','C']},'2',()=>0);
  assert.equal(wheel.drawn['2'],'B');
  wheel=draw({...wheel,custom:['A','C','B']},'3',()=>0);
  assert.equal(wheel.drawn['3'],'C');
  wheel=draw(wheel,'4',()=>0);
  assert.equal(wheel.drawn['4'],'A');
  assert.deepEqual(wheel.used,{'カスタム':['A']});
});

test('legacy custom history is carried over only for the matching candidate set',()=>{
  const config={...defaults};
  const game=startGame('prediction',units,participants,config) as Prediction;
  const roulette={...game.roulette,category:'カスタム' as const,enabled:true,custom:['B','A'],
    drawn:{'1':'A'},used:{'["カスタム",["A","B"]]':['A'],'["カスタム",["A","Z"]]':['Z']}};
  const store={...initial,players:[{...players[0],points:10},...players.slice(1)],game:{...game,roulette}};
  const loaded=decode(JSON.stringify(store));
  assert.deepEqual(loaded.players,store.players);
  assert.equal(loaded.game?.id,game.id);
  const restored=(loaded.game as Prediction).roulette;
  assert.deepEqual(restored.drawn,{'1':'A'});
  assert.deepEqual(restored.used,{'カスタム':['A']});
  assert.equal(draw(restored,'2',()=>0).drawn['2'],'B');
  const ambiguous=decode(JSON.stringify({...store,game:{...store.game,roulette:{...roulette,custom:['A','C']}}})).game as Prediction;
  assert.deepEqual(ambiguous.roulette.drawn,{'1':'A'});
  assert.deepEqual(ambiguous.roulette.used,{});
});

test('roulette catalog has the exact expanded decks and one canonical entry per initial',()=>{
  assert.deepEqual(categoryNames,['年代','ジャンル','タイトル','アーティスト','テーマ','カスタム']);
  assert.deepEqual(Object.values(categories).map(candidates=>candidates.length),[5,8,49,8,12,0]);
  assert.equal(Object.values(categories).reduce((sum,deck)=>sum+deck.length,0),82);
  for (const deck of Object.values(categories)) assert.equal(new Set(deck).size,deck.length);
  const expected='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ';
  assert.deepEqual(categories.タイトル.slice(0,44),Array.from(expected,kana=>`「${kana}」から始まる曲`));
  const allowed={か:'が',き:'ぎ',く:'ぐ',け:'げ',こ:'ご',さ:'ざ',し:'じ',す:'ず',せ:'ぜ',そ:'ぞ',
    た:'だ',ち:'ぢ',つ:'づ',て:'で',と:'ど',は:'ばぱ',ひ:'びぴ',ふ:'ぶぷ',へ:'べぺ',ほ:'ぼぽ'};
  for (const [kana,variants] of Object.entries(allowed)) {
    assert.equal(titleInitialHint(`「${kana}」から始まる曲`),`※${[...variants].map(variant=>`「${variant}」`).join('')}から始まる曲もOK！`);
    for (const variant of variants) assert(!categories.タイトル.includes(`「${variant}」から始まる曲`));
  }
  assert.equal(titleInitialHint('「あ」から始まる曲'),undefined);
  assert.equal(titleInitialHint('英語だけのタイトル'),undefined);
});

test('every expanded built-in deck cycles once before a repeat and stores bare prompts',()=>{
  for (const category of categoryNames) {
    if (category==='カスタム') continue;
    let roulette:Roulette={...rouletteDefaults,enabled:true,category};
    for (let i=0;i<categories[category].length;i++) roulette=draw(roulette,String(i),()=>0);
    assert.deepEqual(Object.values(roulette.drawn),categories[category]);
    assert.deepEqual(roulette.used[rouletteDeckKey(category,categories[category])],categories[category]);
    assert.equal(draw(roulette,'next',()=>0).drawn.next,categories[category][0]);
  }
});

test('retired categories and expanded histories migrate without losing the game or its last draw',()=>{
  const game=startGame('blackjack',group(players,2,()=>0),participants,{...defaults,team:true}) as Blackjack;
  const history={
    '["ジャンル",["J-POP","アニメソング","ダンス曲","バラード","ロック"]]':['J-POP','ダンス曲'],
    '["タイトル",["ひらがなが入る曲","季節を含む曲","数字が入る曲","色が入る曲","英語だけのタイトル"]]':['数字が入る曲','英語だけのタイトル'],
    '["テーマ",["友情","夜","恋","応援","旅"]]':['恋','応援','夜'],
    '["思い出",["学生時代"]]':['学生時代'],
    'カスタム':['既出'],
  };
  for (const category of ['思い出','チャレンジ']) {
    const roulette={...game.roulette,category,enabled:true,mode:'round',used:history,custom:['既出','未抽選'],drawn:{1:'旧お題'}};
    const old={...initial,revision:'legacy',players:players.map(p=>({...p,points:10})),game:{...game,roulette}};
    const migrated=decode(JSON.stringify(old));
    assert.deepEqual(migrated.players,old.players);
    assert.equal(migrated.revision,old.revision);
    const restored=(migrated.game as Blackjack).roulette;
    assert.deepEqual(migrated.game,{...old.game,roulette:restored});
    assert.equal(restored.category,'年代');
    assert.deepEqual(restored.drawn,{1:'旧お題'});
    assert.deepEqual(restored.custom,roulette.custom);
    assert.deepEqual(restored.used,{
      'カスタム':['既出'],
      [rouletteDeckKey('ジャンル',categories.ジャンル)]:['J-POP'],
      [rouletteDeckKey('タイトル',categories.タイトル)]:['数字が入るタイトル','英語だけのタイトル'],
      [rouletteDeckKey('テーマ',categories.テーマ)]:['恋愛','応援'],
    });
    assert.equal(draw(restored,'1',()=>0),restored);
    assert.equal(draw({...restored,category:'ジャンル'},'2',()=>0).drawn['2'],'K-POP');
    assert.equal(draw({...restored,category:'カスタム'},'2',()=>0).drawn['2'],'未抽選');
    assert.deepEqual(decode(encode(migrated)),migrated);
    assert.throws(()=>decode(JSON.stringify({...old,game:{...old.game,roulette:{...roulette,category:'無効'}}})));
  }
});
