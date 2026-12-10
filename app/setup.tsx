'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Shuffle, UserPlus, Users } from 'lucide-react';
import { Button, Heading, Primary, Toggle } from './ui';
import { difficulties, gameInfo, metricLabels, metrics, teamColors, type Game } from '../lib/catalog';
import { defaults, maxTimerMinutes, rouletteDefaults, type Player, type Roulette, type Session, type Unit } from '../lib/model';
import { defaultWolves, formatScore, group, maxWolves, parseInteger, startGame } from '../lib/rules';

export default function Setup({kind,players,labels,prior,add,back,launch}: {
  kind:Game,players:Player[],labels:ReadonlyMap<string,string>,prior?:Session,add:(name:string)=>void,back:()=>void,launch:(game:Session)=>void;
}) {
  const [config,setConfig] = useState(prior?.config ?? defaults);
  const [excluded,setExcluded] = useState<string[]>(()=>prior ? players.filter(p=>!prior.participants.includes(p.id)).map(p=>p.id) : []);
  const [step,setStep] = useState<'settings'|'players'|'teams'>('settings');
  const [teams,setTeams] = useState<Unit[]>(prior?.config.team ? prior.units : []);
  const [moving,setMoving] = useState<string | null>(null);
  const [name,setName] = useState('');
  const [targetInput,setTargetInput] = useState(formatScore(config.target));
  const [minimum,setMinimum] = useState(String(config.minSongs));
  const [wolfOverride,setWolfOverride] = useState(prior ? prior.config.wolfCount : null);
  const [minutes,setMinutes] = useState(String(config.timerMinutes));
  const selected = useMemo(()=>players.filter(player=>!excluded.includes(player.id)),[players,excluded]);
  const change = (patch:Partial<typeof config>) => setConfig(current=>({...current,...patch}));
  const teamCount = Math.min(config.teamCount,Math.max(2,selected.length));
  const wolfCount = Math.min(wolfOverride ?? defaultWolves(selected.length),maxWolves(selected.length));
  const target = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(targetInput.trim());
  const targetValue = target ? Number(target[1])*1000+Number((target[2] ?? '').padEnd(3,'0')) : 0;
  const minValue = parseInteger(minimum);
  const timerValue = parseInteger(minutes);
  const validTimer = timerValue !== null && timerValue >= 1 && timerValue <= maxTimerMinutes;
  const validConfig = kind === 'blackjack' ? (!config.targetMode || targetValue > 0) && minValue !== null && minValue > 0
    : kind !== 'wolf' || !config.timer || validTimer;
  const validRoster = selected.length >= (config.team ? 2 : gameInfo[kind].min);
  const priorRoulette: Roulette = prior && 'roulette' in prior ? prior.roulette : rouletteDefaults;
  function play(units:Unit[]) {
    if (!validConfig || !validRoster || units.some(unit=>!unit.members.length)) return;
    launch(startGame(kind,units,selected.map(p=>p.id),{
      ...config,teamCount,wolfCount,target:targetValue || defaults.target,minSongs:minValue || defaults.minSongs,
      timerMinutes:validTimer ? timerValue : defaults.timerMinutes,
    },priorRoulette));
  }
  function advance() {
    if (!config.team) return play(group(selected,0));
    const memberIds = teams.flatMap(team=>team.members);
    if (teams.length !== teamCount || memberIds.length !== selected.length || selected.some(p=>!memberIds.includes(p.id))) setTeams(group(selected,teamCount));
    setStep('teams');
  }
  return <div className="flow">
    <Heading eyebrow={gameInfo[kind].english} title={step==='settings' ? gameInfo[kind].name : step==='players' ? '参加者を選ぶ' : 'チーム編成'}>
      <p className="subtle">{step==='settings' ? 'プレイするルールを選んでください。' : step==='players' ? '名前をタップして参加・休憩を切り替えます。' : '名前を選び、移動先のチームをタップします。'}</p>
    </Heading>
    {step==='settings' && <section className="panel stack">
      {kind!=='wolf' && <label className="field">対戦形式<select value={String(config.team)} onChange={e=>change({team:e.target.value==='true'})}><option value="false">個人戦</option><option value="true">チーム戦</option></select></label>}
      {kind==='blackjack' && <>
        <label className="field">モード<select value={String(config.targetMode)} onChange={e=>change({targetMode:e.target.value==='true'})}><option value="false">クラシック · 目標21</option><option value="true">ターゲット · 実得点を加算</option></select></label>
        {config.targetMode && <label className="field">目標点<input inputMode="decimal" value={targetInput} onChange={e=>setTargetInput(e.target.value)} aria-invalid={!targetValue}/><small>0より大きい数値、小数第3位まで</small></label>}
        <label className="field">最低歌唱数<input inputMode="numeric" value={minimum} onChange={e=>setMinimum(e.target.value)} aria-invalid={minValue===null || minValue<1}/></label>
        {config.team && <label className="field">チーム内の歌唱者<select value={String(config.rotation)} onChange={e=>change({rotation:e.target.value==='true'})}><option value="true">順番制</option><option value="false">自由選択</option></select></label>}
      </>}
      {kind==='wolf' && <>
        <div className="field">
          <label className="field">ミッション難易度<select aria-describedby="mission-difficulty-hint" value={config.difficulty} onChange={e=>change({difficulty:e.target.value as typeof config.difficulty})}>{difficulties.map(level=><option key={level}>{level}</option>)}</select></label>
          <small id="mission-difficulty-hint" className="subtle">対立型では難易度に関係なく共通の閾値を使います。</small>
        </div>
        <fieldset className="stack"><legend>採点に使う項目</legend><p className="subtle">採点機に表示されない項目は外してください。ビブラートは秒数ではなく回数を使います。</p>
          {metrics.map(metric=><Toggle key={metric} checked={config.metrics.includes(metric)} onChange={on=>{
            if (on) change({metrics:metrics.filter(item=>item===metric || config.metrics.includes(item))});
            else if (config.metrics.length>1) change({metrics:config.metrics.filter(item=>item!==metric)});
          }}>{metricLabels[metric]}</Toggle>)}
        </fieldset>
        <Toggle checked={config.timer} onChange={timer=>change({timer})}>議論タイマー</Toggle>
        {config.timer && <label className="field">議論時間（分）<input inputMode="numeric" value={minutes} onChange={e=>setMinutes(e.target.value)} aria-invalid={!validTimer}/></label>}
      </>}
      <Primary disabled={!validConfig} onClick={()=>setStep('players')}>参加者を選ぶ <ArrowRight size={19}/></Primary>
    </section>}
    {step==='players' && <>
      <section className="panel stack">
        <form className="inline-form" onSubmit={e=>{e.preventDefault();if(name.trim()){add(name.trim());setName('');}}}>
          <input aria-label="参加者名" placeholder="名前を追加" value={name} onChange={e=>setName(e.target.value)} maxLength={30}/>
          <Button type="submit" disabled={!name.trim()}><UserPlus size={18}/> 追加</Button>
        </form>
        <div className="actions"><Button onClick={()=>setExcluded([])}>全員選択</Button><Button onClick={()=>setExcluded(players.map(p=>p.id))}>全員解除</Button></div>
        <div className="roster">
          <div><h2><Users size={17}/> 参加 · {selected.length}人</h2><div className="chips">{selected.map(player=><Button key={player.id} onClick={()=>setExcluded([...excluded,player.id])}>{labels.get(player.id)}</Button>)}</div></div>
          <div><h2>休憩 · {excluded.length}人</h2><div className="chips">{players.filter(player=>excluded.includes(player.id)).map(player=><Button key={player.id} onClick={()=>setExcluded(excluded.filter(id=>id!==player.id))}>{labels.get(player.id)}</Button>)}</div></div>
        </div>
        {config.team && validRoster && <label className="field">チーム数<select value={teamCount} onChange={e=>change({teamCount:Number(e.target.value)})}>{selected.slice(1).map((_,i)=><option key={i} value={i+2}>{i+2}チーム</option>)}</select></label>}
        {kind==='wolf' && validRoster && <label className="field">人狼の人数<select value={wolfOverride === null ? 'auto' : wolfCount} onChange={e=>setWolfOverride(e.target.value==='auto' ? null : Number(e.target.value))}><option value="auto">自動（{defaultWolves(selected.length)}人）</option>{Array.from({length:maxWolves(selected.length)},(_,i)=><option value={i+1} key={i}>{i+1}人</option>)}</select></label>}
        {!validRoster && <p className="subtle">{config.team ? 2 : gameInfo[kind].min}人以上を選んでください。</p>}
        <Primary disabled={!validRoster} onClick={advance}>{config.team ? 'チームを編成' : 'ゲーム開始'} <ArrowRight size={19}/></Primary>
      </section>
    </>}
    {step==='teams' && <section className="panel stack">
      <Button onClick={()=>{setTeams(group(selected,teamCount));setMoving(null);}}><Shuffle size={19}/> 均等にランダム編成</Button>
      <div className="roster">{teams.map((team,index)=><div className="team" key={team.id} style={{borderColor:teamColors[index%teamColors.length]}}>
        <h2>{team.name} · {team.members.length}人</h2>
        <div className="chips">{team.members.map(id=><Button key={id} aria-pressed={moving===id} onClick={()=>setMoving(moving===id ? null : id)}>{labels.get(id)}</Button>)}</div>
        <Button disabled={!moving || team.members.includes(moving)} onClick={()=>{
          if (!moving) return;
          setTeams(teams.map(entry=>({...entry,members:entry.id===team.id ? [...entry.members,moving] : entry.members.filter(id=>id!==moving)})));
          setMoving(null);
        }}>このチームへ移動</Button>
      </div>)}</div>
      {teams.some(team=>!team.members.length) && <p role="status">空のチームにメンバーを移動してください。</p>}
      <Primary disabled={teams.some(team=>!team.members.length)} onClick={()=>play(teams)}>ゲーム開始 <ArrowRight size={19}/></Primary>
    </section>}
    <Button className="quiet" onClick={()=>step==='settings' ? back() : setStep(step==='teams' ? 'players' : 'settings')}><ArrowLeft size={17}/> 戻る</Button>
  </div>;
}
