'use client';

import { ArrowRight, ChevronRight, Clock3, Dices, Mic2, RotateCcw, Shield, Swords, Trophy, Vote } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { categories, categoryNames, metricLabels, titleInitialHint } from '../lib/catalog';
import { maxCustomCandidates, maxCustomInputLength, type Blackjack, type Mission, type Prediction, type Roulette, type Session, type Wolf } from '../lib/model';
import { unitLabel } from '../lib/player-labels';
import {
  active, beginDecisions, decide, draw, finishBlackjack, formatScore, nextPrediction, openPrediction, parseInteger, parseScore,
  predict, predictionRanking, resultPoints, rouletteKey, tallyBlackjack, target, vote, voteOptions, wolfResults,
} from '../lib/rules';
import { voteCounts } from '../lib/votes';
import { Button, Confetti, Heading, PointsNumber, Primary, ScoreField, Secret, Toggle } from './ui';

type PlayProps<T extends Session> = {
  game:T; labels:ReadonlyMap<string,string>; update:(game:T,afterSave?:()=>void)=>void; animate:boolean; sound:boolean;
  home:()=>void; replay:()=>void; configure:()=>void;
};

let audioContext: AudioContext | undefined;

export function prepareSound() {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state==='suspended') void audioContext.resume().catch(()=>{});
    return audioContext;
  } catch {
    return undefined;
  }
}

export function beep() {
  const context = prepareSound();
  if (!context) return;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.frequency.setValueAtTime(640,context.currentTime);
  oscillator.frequency.setValueAtTime(860,context.currentTime+0.075);
  volume.gain.setValueAtTime(0.06,context.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001,context.currentTime+0.17);
  oscillator.connect(volume).connect(context.destination);
  oscillator.onended=()=>{
    oscillator.disconnect();
    volume.disconnect();
  };
  oscillator.start();
  oscillator.stop(context.currentTime+0.18);
}

function DrawResult({value,hint,spinning,finish}: {value:string,hint?:string,spinning:boolean,finish:()=>void}) {
  const [expanded,setExpanded] = useState(false);
  const [clipped,setClipped] = useState(false);
  const preview = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(()=>{
    const element = preview.current;
    if (!element || expanded) return;
    const observer = new ResizeObserver(()=>{
      setClipped(element.scrollHeight>element.clientHeight);
    });
    observer.observe(element);
    return ()=>observer.disconnect();
  },[expanded]);

  return <>
    <motion.div role="status" className="draw" aria-describedby={hint ? `${id}-hint` : undefined} initial={spinning ? {rotateX:-280,scale:0.7,opacity:0.5} : false}
      animate={{rotateX:0,scale:1,opacity:1}} transition={{duration:0.75,ease:'easeOut'}} onAnimationComplete={finish}>
      <p id={id} ref={preview} className={expanded ? 'draw-full' : 'draw-preview'} tabIndex={expanded ? 0 : undefined}>{value}</p>
    </motion.div>
    {hint && <p id={`${id}-hint`} className="subtle">{hint}</p>}
    {(clipped || expanded) && <Button aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(!expanded)}>
      {expanded ? '候補の全文を閉じる' : '候補の全文を表示'}
    </Button>}
  </>;
}

export function RouletteBox({game,update,canDraw,animate}: {
  game:Blackjack|Prediction; update:(roulette:Roulette,afterSave?:()=>void)=>void; canDraw:boolean; animate:boolean;
}) {
  const roulette = game.roulette;
  const key = rouletteKey(game);
  const result = roulette.drawn[key];
  const hint = result && roulette.drawnCategories?.[key]==='タイトル' ? titleInitialHint(result) : undefined;
  const lockMode = !canDraw || !!Object.keys(roulette.drawn).length;
  const [custom,setCustom] = useState(roulette.custom.join('\n'));
  const [spinning,setSpinning] = useState(false);
  const entries = [...new Set(custom.split('\n').map(line=>line.trim()).filter(Boolean))];
  const customCountId = useId();
  const tooMany = entries.length>maxCustomCandidates;
  const tooLong = custom.length>maxCustomInputLength;
  const selection = roulette.category==='カスタム' ? roulette.custom : categories[roulette.category];
  function spin() {
    if (!canDraw || result || !selection.length) return;
    if (animate) setSpinning(true);
    update(draw(roulette,key));
  }
  return <section className="panel stack roulette">
    <Toggle checked={roulette.enabled} onChange={enabled=>update({...roulette,enabled})}><Dices size={20}/> 選曲ルーレット</Toggle>
    {roulette.enabled && <>
      <div className="grid-pair">
        <label className="field">カテゴリ<select value={roulette.category} onChange={e=>update({...roulette,category:e.target.value as Roulette['category']})}>{categoryNames.map(name=><option key={name}>{name}</option>)}</select></label>
        {game.kind==='blackjack' && <label className="field">抽選単位<select value={roulette.mode} disabled={lockMode} onChange={e=>update({...roulette,mode:e.target.value as Roulette['mode']})}><option value="singer">歌唱者ごと</option><option value="round">ラウンドごと</option></select></label>}
      </div>
      {roulette.category==='カスタム' && <details>
        <summary>カスタム候補を編集</summary>
        <div className="stack">
          <label className="field">1行に1候補<textarea value={custom} onChange={e=>setCustom(e.target.value)}
            aria-invalid={tooMany || tooLong || undefined} aria-describedby={`${customCountId} ${customCountId}-length`}/></label>
          <p id={customCountId} className={tooMany ? 'subtle field-error' : 'subtle'}>
            有効な候補 {entries.length} / 最大 {maxCustomCandidates} 件
            {tooMany && '。候補を減らしてください。'}
          </p>
          <p id={`${customCountId}-length`} className={tooLong ? 'subtle field-error' : 'subtle'}>
            入力文字数 {custom.length} / 最大 {maxCustomInputLength}
            {tooLong && '。上限を超えています。入力を短くしてください。'}
          </p>
          <Button disabled={tooMany || tooLong} onClick={()=>
            update({...roulette,custom:entries},()=>setCustom(entries.join('\n')))
          }>候補を保存</Button>
        </div>
      </details>}
      {result ? <DrawResult key={result} value={result} hint={hint} spinning={spinning} finish={()=>setSpinning(false)}/>
        : canDraw && <Button onClick={spin} disabled={!selection.length}><Dices size={18}/> 抽選する</Button>}
    </>}
  </section>;
}

function Singer({unit,labels,current,change}: {
  unit:Session['units'][number]; labels:ReadonlyMap<string,string>; current:string; change?:(id:string)=>void;
}) {
  const label = (id:string)=>labels.get(id) ?? '';
  return <div className="singer"><span className="feature-icon"><Mic2 size={24}/></span><div><p className="eyebrow">歌唱者</p><h2>{unitLabel(unit,labels)}</h2>
    {unit.id!==unit.members[0] && (change && unit.members.length>1 ? <label className="field">マイクを担当する人<select value={current} onChange={e=>change(e.target.value)}>{unit.members.map(id=><option key={id} value={id}>{label(id)}</option>)}</select></label> : <p>{label(current)}</p>)}
  </div></div>;
}

function EndActions({home,replay,configure}: {home:()=>void,replay:()=>void,configure:()=>void}) {
  return <div className="actions result-actions"><Primary onClick={replay}><RotateCcw size={18}/> 再戦</Primary><Button onClick={configure}>設定変更</Button><Button onClick={home}>ホーム</Button></div>;
}

function Awards({game,labels,animate}: {game:Session,labels:ReadonlyMap<string,string>,animate:boolean}) {
  if (!game.credited) return <p className="subtle">ポイントOFFで確定した結果です。</p>;
  const points = resultPoints(game);
  return <ul className="awards">{[...labels].filter(([id])=>points[id]).map(([id,label])=><li key={id}>
    <div>{label}{game.kind==='prediction' && <small>{points[id]>0 ? '誤差が最小のため' : '歌唱側が予想に参加して敗北したため'}</small>}</div>
    <PointsNumber amount={points[id]} animate={animate}/>
  </li>)}</ul>;
}

function BlackjackBoard({game,rows,labels,animate}: {game:Blackjack,rows:Blackjack['standings'],labels:ReadonlyMap<string,string>,animate:boolean}) {
  return <ul className="board">{rows.map(row=>{
    const exact = row.total===target(game);
    const state = exact ? '完全一致' : row.status;
    return <li key={row.id} className={`${exact ? 'exact' : row.status.toLowerCase()} ${animate ? '' : 'still'}`}>
      <div><strong>{unitLabel(game.units.find(unit=>unit.id===row.id),labels)}</strong><small>{row.songs} 曲</small></div>
      <span className="numeric">{game.config.targetMode ? formatScore(row.total) : row.total}</span><span className="state">{state}</span>
    </li>;
  })}</ul>;
}

export function BlackjackPlay({game,labels,update,animate,home,replay,configure}: PlayProps<Blackjack>) {
  const round = `ラウンド ${game.round}`;
  const goal = game.config.targetMode ? formatScore(target(game)) : target(game);
  const status = active(game);
  const name = (id:string)=>unitLabel(game.units.find(unit=>unit.id===id),labels);
  const roulette = game.phase !== 'result' && <RouletteBox key={rouletteKey(game)} game={game} canDraw={game.phase==='songs'} animate={animate} update={(roulette,afterSave)=>update({...game,roulette},afterSave)}/>;
  if (game.phase==='songs') {
    const current = status[game.turn];
    const unit = game.units.find(unit=>unit.id===current.id)!;
    const singer = game.singer || unit.members[game.config.rotation ? current.songs%unit.members.length : 0];
    const valid = parseScore(game.scoreInput)!==null;
    return <>
      <Heading eyebrow={`${round} · ${game.turn+1}/${status.length}`} title="歌唱と採点"><p className="subtle">目標 {goal} · 最低 {game.config.minSongs} 曲</p></Heading>
      <section className="panel"><Singer unit={unit} labels={labels} current={singer} change={game.config.rotation ? undefined : singer=>update({...game,singer})}/></section>
      {roulette}
      <form className="panel stack" onSubmit={e=>{
        e.preventDefault();
        if (!valid) return;
        const scores = [...game.scores];
        scores[game.turn]=game.scoreInput;
        const more = game.turn+1<status.length;
        update({...game,scores,phase:more ? 'songs' : 'totals',turn:more ? game.turn+1 : game.turn,scoreInput:'',singer:''});
      }}>
        <ScoreField key={game.turn} value={game.scoreInput} change={scoreInput=>update({...game,scoreInput})}/>
        {!game.config.targetMode && game.round===1 && game.turn===0 && <p className="score-example">例　87.352点 → 加算は7</p>}
        <p className="subtle">0〜100点、小数第3位まで入力できます。</p>
        <Primary type="submit" disabled={!valid}>採点を入力 <ArrowRight size={18}/></Primary>
      </form>
    </>;
  }
  if (game.phase==='totals') {
    const valid = status.every((_,index)=>parseScore(game.scores[index] ?? '')!==null);
    return <>
      <Heading eyebrow={round} title="ラウンドの合計"><p className="subtle">目標 {goal} · 秘密選択を始める前に採点を修正できます。</p></Heading>
      {valid && <BlackjackBoard game={game} labels={labels} rows={tallyBlackjack(game)} animate={animate}/>}
      <details className="panel"><summary>採点を修正</summary><div className="stack">{status.map((row,index)=><ScoreField key={row.id} label={name(row.id)} value={game.scores[index] ?? ''} change={value=>update({...game,scores:game.scores.map((score,i)=>i===index ? value : score)})}/>)}</div></details>
      {roulette}
      <Primary disabled={!valid} onClick={()=>update(beginDecisions(game))}>採点を確定し、秘密選択へ <ArrowRight size={17}/></Primary>
    </>;
  }
  if (game.phase==='decide') {
    const id = game.voters[game.cursor];
    const row = game.standings.find(row=>row.id===id)!;
    return <>
      <Secret key={`${game.round}:${game.cursor}`} name={name(id)} title="選択画面を開く" animate={animate}
        progress={{index:game.cursor,total:game.voters.length,team:game.config.team}}>
        <h1 data-secret-heading tabIndex={-1}>攻める？ 止まる？</h1><p>合計 {game.config.targetMode ? formatScore(row.total) : row.total} / {goal}</p>
        <div className="actions"><Primary onClick={()=>update(decide(game,'HIT'))}>HIT · 続ける</Primary><Button disabled={row.songs<game.config.minSongs} onClick={()=>update(decide(game,'STAND'))}>STAND · 止まる</Button></div>
        {row.songs<game.config.minSongs && <p className="subtle">最低 {game.config.minSongs} 曲に達するとSTANDできます。</p>}
      </Secret>
      <BlackjackBoard game={game} labels={labels} rows={game.standings} animate={false}/>
    </>;
  }
  if (game.phase==='reveal') return <>
    <Heading eyebrow={round} title="選択を公開"><p className="subtle">目標 {goal}</p></Heading>
    <BlackjackBoard game={game} labels={labels} rows={game.standings} animate={animate}/>
    {roulette}
    <Primary onClick={()=>update(finishBlackjack(game))}>{finishBlackjack(game).phase==='result' ? '結果を見る' : '次のラウンド'} <ArrowRight size={18}/></Primary>
  </>;
  return <>
    <Confetti show={animate && game.winners.length>0}/>
    <div className="panel celebration"><Trophy size={32}/><Heading eyebrow="結果" title={game.winners.length ? `${game.winners.map(name).join('・')} の勝利！` : '全員BUST'} />
      {!game.winners.length && <p>今回は勝者なし。</p>}<Awards game={game} labels={labels} animate={animate}/></div>
    <BlackjackBoard game={game} labels={labels} rows={game.standings} animate={false}/>
    <EndActions {...{home,replay,configure}}/>
  </>;
}

function Guess({unit,animate,progress,commit}: {
  unit:string; animate:boolean; progress:{index:number;total:number;team:boolean}; commit:(guess:number)=>void;
}) {
  const [input,setInput] = useState('');
  const amount = parseScore(input,1);
  return <Secret name={unit} title="予想画面を開く" animate={animate} progress={progress}>
    <h1 data-secret-heading tabIndex={-1}>得点を予想する</h1>
    <form className="stack" onSubmit={e=>{e.preventDefault();if(amount!==null) commit(amount);}}>
      <ScoreField label="予想スコア" value={input} change={setInput} guess/>
      <p className="subtle">0〜100点、小数第1位まで</p>
      <Primary type="submit" disabled={amount===null}>予想を確定</Primary>
    </form>
  </Secret>;
}

export function PredictionPlay({game,labels,update,animate,home}: PlayProps<Prediction>) {
  const unit = game.units[game.turn];
  const singer = game.singer || unit.members[0];
  const name = (id:string)=>unitLabel(game.units.find(unit=>unit.id===id),labels);
  const roulette = <RouletteBox key={rouletteKey(game)} game={game} canDraw={game.phase==='song'} animate={animate} update={(roulette,afterSave)=>update({...game,roulette},afterSave)}/>;
  if (game.phase==='song') return <>
    <Heading eyebrow={`第 ${game.round} 曲`} title="歌唱者と選曲"/>
    <section className="panel"><Singer unit={unit} labels={labels} current={singer} change={singer=>update({...game,singer})}/></section>
    {roulette}
    <section className="panel stack"><h2>歌唱者も予想しますか？</h2><p className="subtle">参加して負けると −3 pt。予想は歌う前に行います。</p><div className="actions">
      <Primary onClick={()=>update(openPrediction(game,true))}>参加する</Primary><Button onClick={()=>update(openPrediction(game,false))}>参加しない</Button>
    </div></section>
  </>;
  if (game.phase==='predict') return <Guess key={`${game.round}:${game.cursor}`} unit={name(game.voters[game.cursor])} animate={animate}
    progress={{index:game.cursor,total:game.voters.length,team:game.config.team}} commit={guess=>update(predict(game,guess))}/>;
  if (game.phase==='score') {
    const actual = parseScore(game.scoreInput);
    return <>
      <Heading eyebrow={`第 ${game.round} 曲`} title="歌唱と採点"><p className="subtle">歌い終わったら実得点を入力してください。</p></Heading>
      <section className="panel"><Singer unit={unit} labels={labels} current={singer}/></section>
      {roulette}
      <form className="panel stack" onSubmit={e=>{e.preventDefault();if(actual!==null) update({...game,actual,phase:'result'});}}>
        <ScoreField value={game.scoreInput} change={scoreInput=>update({...game,scoreInput})}/>
        <p className="subtle">0〜100点、小数第3位まで入力できます。</p>
        <Primary type="submit" disabled={actual===null}>採点を確定し、予想を公開 <ArrowRight size={18}/></Primary>
      </form>
    </>;
  }
  const ranking = predictionRanking(game);
  const winners = ranking.filter(row=>row.error===ranking[0].error);
  return <>
    <Confetti show={animate && winners.length>0}/>
    <div className="panel celebration"><Trophy size={32}/><Heading eyebrow="予想結果" title={winners.length ? `${winners.map(row=>name(row.id)).join('・')} の勝利！` : '予想参加者なし'}/>
      <p>実得点 <strong className="numeric">{formatScore(game.actual)}</strong></p>
      <div className="actions"><Primary onClick={()=>update(nextPrediction(game))}>次の歌唱者 <ChevronRight size={18}/></Primary><Button onClick={home}>終了</Button></div>
    </div>
    <Awards game={game} labels={labels} animate={animate}/>
    <ol className="board">{ranking.map((row,index)=><motion.li key={row.id} initial={animate ? {opacity:0,x:-12} : false} animate={{opacity:1,x:0}} transition={{delay:animate ? index*0.065 : 0}}>
      <div><strong>{name(row.id)}</strong><small>{ranking.findIndex(entry=>entry.error===row.error)+1}位 · 予想 {formatScore(row.guess,1)}</small></div><span>誤差 {formatScore(row.error)}</span>
    </motion.li>)}</ol>
  </>;
}

function missionText(mission:Mission) {
  const isScore = mission.metric==='score';
  const value = (number:number)=>String(isScore ? number/1000 : number);
  const label = metricLabels[mission.metric].replace(/回数$/,'');
  const unit = isScore ? '点' : '回';
  if (mission.condition==='range') return `${label}${value(mission.threshold)}〜${value(mission.upper)}${unit}`;
  const suffix = {gte:'以上',lte:'以下',lt:'未満',eq:'ちょうど'}[mission.condition];
  return `${label}${value(mission.threshold)}${unit}${suffix}`;
}

function Discussion({game,update,sound,animate}: {game:Wolf,update:(game:Wolf)=>void,sound:boolean,animate:boolean}) {
  const [now,setNow] = useState(()=>Date.now());
  const seconds = game.deadline===null ? null : Math.max(0,Math.ceil((game.deadline-now)/1000));
  useEffect(()=>{
    if (game.deadline===null) return;
    const timer = window.setInterval(()=>{
      setNow(Date.now());
    },200);
    return ()=>clearInterval(timer);
  },[game.deadline]);
  useEffect(()=>{
    if (seconds!==0 || !sound || !game.deadline || Date.now()-game.deadline>1500) return;
    beep();
  },[seconds,sound,game.deadline]);
  function adjust(minutes:number) {
    if (game.deadline===null) return;
    if (sound) prepareSound();
    const time = Date.now();
    const remaining = Math.max(0,game.deadline-time);
    setNow(time);
    update({...game,deadline:time+Math.max(0,remaining+minutes*60_000)});
  }
  return <>
    <Heading eyebrow="カラオケ人狼" title="議論タイム"><p className="subtle">市民 {game.participants.length-game.wolves.length} 人 · 人狼 {game.wolves.length} 人</p></Heading>
    <div className={`panel celebration timer ${seconds===0 && animate ? 'expired' : ''}`}>
      <Clock3 size={29}/>
      {seconds===null ? <p>タイマーOFF</p> : <>
        <strong className="numeric" aria-label="残り時間">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</strong>
        <p role="status">{seconds===0 ? '時間です。延長または投票に進めます。' : ''}</p>
        <div className="actions"><Button onClick={()=>adjust(-1)} disabled={seconds===0}>−1 分</Button><Button onClick={()=>adjust(1)}>＋1 分</Button></div>
      </>}
    </div>
    <div className="panel grid-pair">{game.config.metrics.map(metric=><div key={metric}><small>{metricLabels[metric]}</small><p className="numeric">{game.values[metric]}</p></div>)}</div>
    <Primary onClick={()=>update({...game,phase:'vote',cursor:0})}>秘密投票へ <ArrowRight size={18}/></Primary>
  </>;
}

function Ballot({game,labels,update,animate}: PlayProps<Wolf>) {
  const [candidate,setCandidate] = useState('');
  const options = voteOptions(game);
  const name = (id:string)=>labels.get(id) ?? '';
  return <Secret name={name(game.participants[game.cursor])} title="投票画面を開く" animate={animate} headingLevel={2}
    progress={{index:game.cursor,total:game.participants.length}}>
    <h2 className="secret-title" data-secret-heading tabIndex={-1}>{game.phase==='runoff' ? '処刑候補を選ぶ' : '投票先を選ぶ'}</h2>
    {options.length>0 && <div className="choices ballot-choices" role="group" aria-label="投票候補" tabIndex={0}>
      {options.map(id=><Button aria-pressed={candidate===id} key={id} onClick={()=>setCandidate(id)}>{name(id)}</Button>)}
    </div>}
    <div className="stack ballot-controls">
      <p role="status">{candidate ? `選択中 · ${name(candidate)}` : options.length ? '投票先を選んでください。' : '選べる候補がいないため棄権になります。'}</p>
      <Primary disabled={options.length>0 && !candidate} onClick={()=>update(vote(game,candidate || null))}>{options.length ? '投票を確定' : '棄権を確定'}</Primary>
    </div>
  </Secret>;
}

export function WolfPlay(props: PlayProps<Wolf>) {
  const {game,labels,update,animate,sound,home,replay,configure} = props;
  const name = (id:string)=>labels.get(id) ?? '';
  if (game.phase==='roles') {
    const id=game.participants[game.cursor];
    const wolf=game.wolves.includes(id);
    const others=game.wolves.filter(player=>player!==id);
    return <Secret key={game.cursor} name={name(id)} title="役職カードを開く" animate={animate} flip
      progress={{index:game.cursor,total:game.participants.length}}>
      <span className="feature-icon">{wolf ? <Swords size={26}/> : <Shield size={26}/>}</span>
      <h1 data-secret-heading tabIndex={-1}>あなたは{wolf ? '人狼' : '市民'}</h1>
      <div className="mission"><p className="eyebrow">陣営ミッション</p><strong>{missionText(game.missions[wolf ? 'wolf' : 'citizen'])}</strong></div>
      {wolf && others.length>0 && <p>仲間 · {others.map(name).join('、')}</p>}
      <Primary onClick={()=>{
        const cursor=game.cursor+1;
        update({...game,cursor,phase:cursor===game.participants.length ? 'sing' : 'roles'});
      }}>確認完了 · カードを閉じる</Primary>
    </Secret>;
  }
  if (game.phase==='sing') {
    const valid = game.config.metrics.every(metric=>(metric==='score' ? parseScore(game.values[metric] ?? '') : parseInteger(game.values[metric] ?? ''))!==null);
    return <>
      <Heading eyebrow="カラオケ人狼" title="リレー歌唱"><p className="subtle">みんなが知っている1曲を選び、交代しながら歌ってください。</p></Heading>
      <form className="panel stack" onSubmit={e=>{
        e.preventDefault();
        if (valid) {
          if (sound && game.config.timer) prepareSound();
          update({...game,phase:'discussion',deadline:null});
        }
      }}>
        <h2>歌唱後の採点</h2><p className="subtle">対象の全指標を入力してください。得点は0〜100点で小数第3位まで、回数は0以上の整数です。</p>
        {game.config.metrics.map(metric=><ScoreField key={metric} label={metricLabels[metric]} value={game.values[metric] ?? ''} integer={metric!=='score'} change={value=>update({...game,values:{...game.values,[metric]:value}})}/>)}
        <Primary type="submit" disabled={!valid}>採点を確定し、議論へ <ArrowRight size={18}/></Primary>
      </form>
    </>;
  }
  if (game.phase==='discussion') return <Discussion {...{game,update,sound,animate}}/>;
  if (game.phase==='vote' || game.phase==='runoff') return <>
    <Heading title={game.phase==='vote' ? '秘密投票' : '決選投票'}/>
    {game.phase==='runoff' && <details className="subtle">
      <summary>決選候補（{game.candidates.length}人）</summary>
      <p>{game.candidates.map(name).join('、')}</p>
    </details>}
    <Ballot key={`${game.phase}:${game.cursor}`} {...props}/>
  </>;
  const result = wolfResults(game);
  const points = resultPoints(game);
  return <>
    <Confetti show={animate}/>
    <div className="panel celebration"><Trophy size={32}/><Heading eyebrow="投票結果" title={result.caught ? '市民が人狼を見破った！' : '人狼が逃げ切った！'}/>
      {game.executed.length>4 ? <details>
        <summary>処刑 · {game.executed.length===game.participants.length ? '全員 ' : ''}{game.executed.length}人</summary>
        <p>{game.executed.map(name).join('、')}</p>
      </details> : <p>処刑 · {game.executed.map(name).join('、') || 'なし'}</p>}
      {!game.credited && <p className="subtle">ポイントOFFで確定した結果です。</p>}
    </div>
    <div className="grid-pair">{(['citizen','wolf'] as const).map(side=>{
      const members=game.participants.filter(id=>game.wolves.includes(id)===(side==='wolf'));
      return <section className="panel stack faction-result" key={side}>
        <h2>{side==='wolf' ? '人狼' : '市民'} · {result[side] ? 'ミッション達成' : '未達成'}</h2>
        {game.credited && <p className="faction-points">1人あたり <PointsNumber amount={points[members[0]] ?? 0} animate={animate}/></p>}
        <p>{missionText(game.missions[side])}</p><small>実測値 · {game.values[game.missions[side].metric]}</small>
        {members.length>4 ? <details className="subtle">
          <summary>{members.length}人の名前</summary><p>{members.map(name).join('、')}</p>
        </details> : <p className="subtle">{members.map(name).join('、')}</p>}
      </section>;
    })}</div>
    <EndActions {...{home,replay,configure}}/>
    {game.ballots.length>0 && <details className="panel vote-details">
      <summary><Vote size={18}/> 投票の内訳</summary>
      <div className="stack">{game.ballots.map((ballots,index)=><section className="stack" key={index}>
        <h2>{index===0 ? '初回投票' : '決選投票'}</h2>
        <p>{Object.entries(voteCounts(ballots)).map(([id,count])=>`${name(id)} ${count}票`).join(' · ')}</p>
        <ul className="awards">{ballots.map((id,i)=><li key={game.participants[i]}><span>{name(game.participants[i])}</span><span>{id ? name(id) : '棄権'}</span></li>)}</ul>
      </section>)}</div>
    </details>}
  </>;
}
