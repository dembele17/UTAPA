import assert from 'node:assert/strict';
import test from 'node:test';
import { metrics, type Metric } from '../lib/catalog';
import { decode, defaults, encode, initial, type Config, type Mission, type Wolf } from '../lib/model';
import { group, makeMissions, missionMet, saveGame, startGame, vote } from '../lib/rules';

const levels = ['EASY','NORMAL','HARD'] as const;
const subsets = Array.from({length:15},(_,index)=>metrics.filter((_,i)=>(index+1) & (1<<i)));
const opposed = {
  score:[75_000,80_000,85_000,90_000],scoop:[5,10,15,20],kobushi:[2,4,6,8],vibrato:[2,4,6,8],
};
// Each tuple is [gte, lte, range lower, range upper] in EASY, NORMAL, HARD order.
const independent = {
  score:[[75_000,90_000,70_000,90_000],[80_000,85_000,75_000,85_000],[85_000,80_000,80_000,85_000]],
  scoop:[[5,20,0,20],[10,10,5,15],[15,5,8,12]],
  kobushi:[[2,10,0,10],[4,5,2,8],[6,2,3,5]],
  vibrato:[[2,10,0,10],[5,5,2,8],[8,2,3,5]],
};
const conditions = ['gte','lte','range'] as const;
const config = (enabled:Metric[],difficulty:Config['difficulty'])=>({...defaults,metrics:enabled,difficulty});
const slot = (index:number,length:number)=>(index+0.5)/length;
function generate(settings:Config, ...rolls:number[]) {
  const missions=makeMissions(settings,()=>{
    assert.ok(rolls.length,'unexpected or repeated draw');
    return rolls.shift()!;
  });
  assert.equal(rolls.length,0,'unused draw');
  return missions;
}

function expected(metric:Metric,level:number,condition:typeof conditions[number]):Mission {
  const [gte,lte,lower,upper] = independent[metric][level];
  if (condition==='range') return {metric,condition,threshold:lower,upper};
  const threshold = condition==='gte' ? gte : lte;
  return {metric,condition,threshold,upper:threshold};
}

test('mode is split evenly for every enabled metric subset and difficulty',()=>{
  for (const enabled of subsets) for (const difficulty of [...levels,'RANDOM'] as const) {
    const counts={opposed:0,independent:0};
    for (let index=0;index<100;index++) {
      const roll=slot(index,100);
      const missions = makeMissions(config(enabled,difficulty),()=>roll);
      const mode = Object.values(missions).some(mission=>mission.condition==='lt') ? 'opposed' : 'independent';
      counts[mode]++;
      for (const mission of Object.values(missions)) {
        assert.ok(enabled.includes(mission.metric));
        assert.notEqual(mission.condition,'eq');
      }
    }
    assert.deepEqual(counts,{opposed:50,independent:50});
  }
});

test('opposed metrics and cutoffs are uniform across all difficulties and both assignments',()=>{
  for (const enabled of subsets) for (const difficulty of [...levels,'RANDOM'] as const) {
    enabled.forEach((metric,index)=>opposed[metric].forEach((threshold,cutoff)=>{
      const high={metric,condition:'gte',threshold,upper:threshold};
      const low={...high,condition:'lt'};
      const rolls=[0.4999,slot(index,enabled.length),slot(cutoff,4)];
      for (const orientation of [0,0.4999,0.5,0.9999]) {
        const pair=generate(config(enabled,difficulty),...rolls,orientation);
        assert.deepEqual(pair,orientation<0.5 ? {citizen:high,wolf:low} : {citizen:low,wolf:high});
        const max=metric==='score' ? 100_000 : Number.MAX_SAFE_INTEGER;
        for (const value of [0,threshold-1,threshold,threshold+1,max]) {
          assert.equal(missionMet(pair.citizen,value),orientation<0.5 ? value>=threshold : value<threshold);
          assert.notEqual(missionMet(pair.citizen,value),missionMet(pair.wolf,value));
        }
      }
    }));
  }
  // Traverse every metric, cutoff and assignment together on an equally spaced grid.
  const frequencies=new Map<string,number>();
  for (let i=0;i<8;i++) for (let j=0;j<8;j++) for (let k=0;k<8;k++) {
    const {citizen} = generate(config([...metrics],'RANDOM'),0,slot(i,8),slot(j,8),slot(k,8));
    const key=JSON.stringify(citizen);
    frequencies.set(key,(frequencies.get(key) ?? 0)+1);
  }
  assert.equal(frequencies.size,32);
  assert.deepEqual(new Set(frequencies.values()),new Set([16]));
});

test('independent metrics are drawn without replacement and use the exact 40/40/20 condition split',()=>{
  for (const enabled of subsets.filter(list=>list.length>1)) for (const [level,difficulty] of levels.entries()) {
    enabled.forEach((citizen,i)=>{
      const remaining=enabled.filter(metric=>metric!==citizen);
      remaining.forEach((wolf,j)=>{
        const counts={gte:0,lte:0,range:0};
        for (let k=0;k<10;k++) for (let l=0;l<10;l++) {
          const citizenCondition=conditions[Math.floor(k/4)];
          const wolfCondition=conditions[Math.floor(l/4)];
          const rolls=[slot(i,enabled.length),slot(j,remaining.length),k/10,l/10];
          const pair=generate(config(enabled,difficulty),0.5,...rolls);
          assert.deepEqual(pair,{citizen:expected(citizen,level,citizenCondition),wolf:expected(wolf,level,wolfCondition)});
          assert.deepEqual(generate(config(enabled,'RANDOM'),0.5,slot(level,3),...rolls),pair);
          counts[pair.citizen.condition as typeof conditions[number]]++;
        }
        assert.deepEqual(counts,{gte:40,lte:40,range:20});
      });
    });
  }
});

test('one enabled metric samples finite weighted pairs symmetrically with distinct, non-complementary predicates',()=>{
  for (const metric of metrics) for (const [level,difficulty] of levels.entries()) {
    // EASY count ranges start at zero and share the lte ceiling, so that pair has identical predicates.
    const excludesLteRange = difficulty==='EASY' && metric!=='score';
    const totalWeight = excludesLteRange ? 24 : 32;
    const totals={gte:0,lte:0,range:0};
    for (let i=0;i<totalWeight;i++) {
      const [first,second]=i<16 ? ['gte','lte'] as const : i<24 ? ['gte','range'] as const : ['lte','range'] as const;
      const pair=generate(config([metric],difficulty),0.5,slot(i,totalWeight),0);
      assert.deepEqual(pair,{citizen:expected(metric,level,first),wolf:expected(metric,level,second)});
      const swapped={citizen:pair.wolf,wolf:pair.citizen};
      assert.deepEqual(generate(config([metric],difficulty),0.5,slot(i,totalWeight),0.5),swapped);
      assert.deepEqual(generate(config([metric],'RANDOM'),0.5,slot(level,3),slot(i,totalWeight),0.5),swapped);
      totals[first]++;
      totals[second]++;
      const max=metric==='score' ? 100_000 : Number.MAX_SAFE_INTEGER;
      const probes=[0,max,...Object.values(pair).flatMap(({threshold,upper})=>[threshold-1,threshold,threshold+1,upper,upper+1])]
        .filter(value=>value>=0 && value<=max);
      assert.ok(probes.some(value=>missionMet(pair.citizen,value)!==missionMet(pair.wolf,value)));
      assert.ok(probes.some(value=>missionMet(pair.citizen,value)===missionMet(pair.wolf,value)));
    }
    assert.deepEqual(totals,excludesLteRange ? {gte:24,lte:16,range:8} : {gte:24,lte:24,range:16});
  }
});

test('every independent threshold and both ends of every range are inclusive',()=>{
  for (const metric of metrics) for (const level of levels.keys()) {
    const gte=expected(metric,level,'gte');
    const lte=expected(metric,level,'lte');
    const range=expected(metric,level,'range');
    assert.deepEqual([-1,0,1].map(delta=>missionMet(gte,gte.threshold+delta)),[false,true,true]);
    assert.deepEqual([-1,0,1].map(delta=>missionMet(lte,lte.threshold+delta)),[true,true,false]);
    assert.deepEqual([range.threshold-1,range.threshold,range.upper,range.upper+1].map(value=>missionMet(range,value)),[false,true,true,false]);
  }
  const {citizen,wolf}=generate(config(['score','vibrato'],'HARD'),0.5,0,0,0,0);
  assert.ok(missionMet(citizen,85_000) && missionMet(wolf,8));
  assert.ok(!missionMet(citizen,84_999) && !missionMet(wolf,7));
});

test('version 1 retains revealed roles, ballots, legacy thresholds and exact-match points across reload',()=>{
  const players=['a','b','c'].map((id,i)=>({id,name:id,points:10+i}));
  const participants=players.map(player=>player.id);
  const legacy:Wolf={...startGame('wolf',group(players,0),participants,config(['score','scoop'],'NORMAL')) as Wolf,
    wolves:['a'],missions:{
      citizen:{metric:'score',condition:'eq',threshold:85_000,upper:90_000},
      wolf:{metric:'scoop',condition:'gte',threshold:10,upper:12},
    },
  };
  const roleProgress={...initial,revision:'legacy',players,game:{...legacy,cursor:1}};
  assert.deepEqual(decode(encode(roleProgress)),roleProgress);
  assert.deepEqual([84_999,85_000,85_001].map(value=>missionMet(legacy.missions.citizen,value)),[false,true,false]);
  const prior={...roleProgress,game:{...legacy,phase:'vote' as const,cursor:2,ballots:[['b','a']],
    values:{score:'85.000',scoop:'9'}}};
  const restored=decode(encode(prior));
  assert.deepEqual(restored,prior);
  const result=saveGame(restored,vote(restored.game as Wolf,'a'));
  assert.deepEqual(result.players.map(player=>player.points),[10,17,18]);
  assert.deepEqual(saveGame(decode(encode(result)),result.game!).players,result.players);
});
