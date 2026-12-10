'use client';

import { ArrowLeft, ArrowRight, ChevronRight, CircleHelp, House, Play, Settings2, Sparkles, Trophy, UserPlus, Users, WifiOff } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { gameInfo, games, type Game } from '../lib/catalog';
import { newId } from '../lib/id';
import { decode, encode, type Session, type Store } from '../lib/model';
import { playerLabels } from '../lib/player-labels';
import { saveGame, startGame } from '../lib/rules';
import { BlackjackPlay, PredictionPlay, RouletteBox, WolfPlay, beep, prepareSound } from './play';
import Setup from './setup';
import { useOffline } from './use-offline';
import { Button, Heading, MicMark, Primary, Sheet, Toggle, Tutorial, gameIcons } from './ui';

const storageKey = 'utapa:v1';
const secretPhases = ['roles','decide','predict','vote','runoff'];
const phaseLabels: Record<Session['phase'],string> = {
  songs:'歌唱と採点', totals:'ラウンドの合計', decide:'秘密の選択', reveal:'選択の公開',
  song:'歌唱者と選曲', predict:'秘密予想', score:'歌唱と採点', result:'結果',
  roles:'役職の受け渡し', sing:'リレー歌唱', discussion:'議論', vote:'秘密投票', runoff:'決選投票',
};
type Screen = 'home'|'play'|'points'|'settings'|'setup';
type Confirmation = {title:string; body:string; action:()=>void};

const offlineMessages = {
  loading:'必要なファイルを準備中です。',
  ready:'オフラインで遊べます。',
  unavailable:'オフラインの準備ができていません。オンライン接続を確認して、ファイルを再取得してください。',
  unsupported:'この環境ではオフライン機能を利用できません。',
  'update-ready':'更新待ちです。現在オフラインで開くと、以前のバージョンが起動します。すべてのタブを閉じて、オンラインで開き直してください。',
  'update-missing':'更新待ちです。オフライン用ファイルが不足しています。すべてのタブを閉じて、オンラインで開き直してください。',
};

export default function Utapa() {
  const [store,setStore] = useState<Store | null>(null);
  const [saving,setSaving] = useState(false);
  const [screen,setScreen] = useState<Screen>('home');
  const [kind,setKind] = useState<Game>('blackjack');
  const [prior,setPrior] = useState<Session>();
  const [help,setHelp] = useState<{game:Game,first:boolean}>();
  const [confirmation,setConfirmation] = useState<Confirmation>();
  const [notice,setNotice] = useState('');
  const [fault,setFault] = useState<'corrupt'|'storage'|null>(null);
  const offline = useOffline(screen==='settings');
  const [name,setName] = useState('');
  const handle = useRef<Store | null>(null);
  const queue = useRef(Promise.resolve());
  const pending = useRef(false);
  const epoch = useRef(0);
  const systemReduced = useReducedMotion();
  const phase = store?.game?.phase;
  const cursor = store?.game?.cursor;
  const turn = store?.game && 'turn' in store.game ? store.game.turn : undefined;
  const players = store?.players;
  const labels = useMemo(()=>playerLabels(players ?? []),[players]);

  useEffect(()=>{
    function load() {
      epoch.current++;
      pending.current=false;
      setSaving(false);
      try {
        const loaded = decode(localStorage.getItem(storageKey));
        handle.current=loaded;
        setStore(loaded);
        setFault(null);
      } catch {
        handle.current=null;
        setStore(null);
        setFault('corrupt');
      }
    }
    load();
    function sync(event:StorageEvent) {
      if (event.key!==null && event.key!==storageKey) return;
      setConfirmation(undefined);
      setHelp(undefined);
      setScreen('home');
      setNotice('別のタブで更新されたデータを読み込みました。');
      load();
    }
    function onRestore(event:PageTransitionEvent) {
      if (!event.persisted) return;
      setScreen('home');
      load();
    }
    window.addEventListener('storage',sync);
    window.addEventListener('pageshow',onRestore);
    return ()=>{
      window.removeEventListener('storage',sync);
      window.removeEventListener('pageshow',onRestore);
    };
  },[]);

  useEffect(()=>{
    const frame = requestAnimationFrame(()=>{
      window.scrollTo({top:0,behavior:'instant'});
      if (screen==='play' && !document.querySelector('dialog[open]')) {
        const heading = document.querySelector<HTMLElement>('main [data-secret-heading]') ?? document.querySelector<HTMLElement>('main h1');
        heading?.focus({preventScroll:true});
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[screen,store?.game?.id,phase,cursor,turn]);

  function commit(transform:(state:Store)=>Store, afterSave?:()=>void, beforeWrite?:(state:Store)=>Store) {
    const previous=handle.current;
    if (!previous || pending.current) return false;
    const changed=transform(previous);
    if (changed===previous) return false;
    const next={...changed,revision:newId()};
    const generation=epoch.current;
    handle.current=next;
    if (afterSave) {
      pending.current=true;
      setSaving(true);
    } else setStore(next);
    const write=()=>{
      if (epoch.current!==generation) return;
      const current=decode(localStorage.getItem(storageKey));
      if (current.revision!==previous.revision) {
        epoch.current++;
        pending.current=false;
        handle.current=current;
        setStore(current);
        setSaving(false);
        setScreen('home');
        setNotice('別のタブで保存が更新されたため、最新の状態を表示しました。');
        return;
      }
      const written=beforeWrite ? beforeWrite(next) : next;
      localStorage.setItem(storageKey,encode(written));
      if (afterSave) {
        pending.current=false;
        handle.current=written;
        setStore(written);
        setSaving(false);
        afterSave();
      }
    };
    queue.current=queue.current.then(()=>{
      if (navigator.locks) return navigator.locks.request(storageKey,write);
      write();
    }).catch(()=>{
      if (epoch.current!==generation) return;
      epoch.current++;
      pending.current=false;
      handle.current=null;
      setStore(null);
      setSaving(false);
      setFault('storage');
    });
    return true;
  }

  function addPlayer(value:string) {
    const clean=value.trim().slice(0,30);
    if (!clean) return;
    commit(state=>({...state,players:[...state.players,{id:newId(),name:clean,points:0}]}));
  }

  function navigate(destination:Screen) {
    if (pending.current) return;
    setNotice('');
    if (destination==='home' && screen!=='home' && store?.game) {
      setConfirmation({title:'ゲームを終了しますか？',body:'進行中のゲームを終了します。確定済みのポイントは残ります。',action:()=>{
        commit(state=>({...state,game:null}),()=>setScreen('home'));
      }});
      return;
    }
    setScreen(destination);
  }

  function select(game:Game) {
    if (!store || pending.current) return;
    if (store.game) {
      setConfirmation({title:'新しいゲームを始めますか？',body:'いま保存されているゲームを終了します。確定済みのポイントは残ります。',action:()=>{
        commit(state=>({...state,game:null}),()=>openSetup(game));
      }});
      return;
    }
    openSetup(game);
  }

  function openSetup(game:Game) {
    setKind(game);
    setPrior(undefined);
    setScreen('setup');
    if (!store?.tutorials.includes(game)) setHelp({game,first:true});
  }

  function closeHelp() {
    if (help?.first) {
      const game=help.game;
      commit(state=>state.tutorials.includes(game) ? state : {...state,tutorials:[...state.tutorials,game]});
    }
    setHelp(undefined);
  }

  function restore() {
    window.location.reload();
  }

  function clearCorruption() {
    try {
      const raw=localStorage.getItem(storageKey);
      if (raw!==null) localStorage.setItem('utapa:recovery',raw);
      localStorage.removeItem(storageKey);
      restore();
    } catch {
      setNotice('端末の保存領域を操作できませんでした。');
    }
  }

  const game=store?.game;
  const accent=screen==='points' ? '#fbbf24' : screen==='play' && game ? gameInfo[game.kind].color : screen==='setup' ? gameInfo[kind].color : '#ed75e5';
  const animate=!!store?.motion && !systemReduced;
  const currentGame=screen==='play' ? game?.kind : screen==='setup' ? kind : undefined;
  function configure() {
    if (!game) return;
    setKind(game.kind);
    setPrior(game);
    setScreen('setup');
  }

  function replay() {
    if (!game) return;
    commit(state=>state.game===game ? saveGame(state,startGame(game.kind,game.units,game.participants,game.config,'roulette' in game ? game.roulette : undefined)) : state,()=>{});
  }

  function home() { navigate('home'); }

  function resumeGame() {
    if (store?.sound) prepareSound();
    setScreen('play');
  }

  function update(next:Session,afterSave?:()=>void) {
    if (!game || next===game) return;
    const result=next.phase==='result' && game.phase!=='result';
    const progress=next.phase!==game.phase || next.cursor!==game.cursor || next.round!==game.round
      || ('turn' in game && 'turn' in next && (next.turn!==game.turn || next.singer!==game.singer
        || next.roulette.drawn!==game.roulette.drawn));
    const startDiscussion=game.kind==='wolf' && game.phase==='sing' && next.kind==='wolf' && next.phase==='discussion';
    if (result && store?.sound) prepareSound();
    commit(state=>{
      if (state.game!==game) return state;
      return result ? saveGame(state,next) : {...state,game:next};
    }, progress || afterSave ? ()=>{
      if (result && store?.sound) beep();
      afterSave?.();
    } : undefined,
      startDiscussion ? state=>{
        const wolf=state.game;
        if (wolf?.kind!=='wolf') return state;
        const deadline=wolf.config.timer ? Date.now()+wolf.config.timerMinutes*60_000 : null;
        return {...state,game:{...wolf,deadline}};
      } : undefined);
  }

  const savingStatus = saving && <p className="loading saving-status" role="status">保存中…</p>;
  return <div className={`shell ${animate ? '' : 'no-motion'}`} style={{'--accent':accent} as CSSProperties}>
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={()=>navigate('home')} aria-label="ウタパ！ ホーム"><MicMark/><span>UTAPA<span className="brand-bang">!</span></span></button>
        <nav aria-label="メインナビゲーション">
          <Button className={`nav-link ${screen==='home' ? 'selected' : ''}`} onClick={()=>navigate('home')} aria-label="ホーム" aria-current={screen==='home' ? 'page' : undefined}><House size={17}/><span>ホーム</span></Button>
          <Button className={`nav-link ${screen==='points' ? 'selected' : ''}`} onClick={()=>navigate('points')} aria-label="ポイント" aria-current={screen==='points' ? 'page' : undefined}><Trophy size={17}/><span>ポイント</span></Button>
          <Button className={`nav-link ${screen==='settings' ? 'selected' : ''}`} onClick={()=>navigate('settings')} aria-label="設定" aria-current={screen==='settings' ? 'page' : undefined}><Settings2 size={17}/><span>設定</span></Button>
        </nav>
      </div>
    </header>
    <main className={screen==='home' ? 'main home' : 'main inner'}>
      {notice && <p className="notice" role="status">{notice}</p>}
      {!store && (fault ? <section className="panel stack flow">
        <Heading title={fault==='corrupt' ? '保存データを開けません' : '端末への保存に失敗しました'}/>
        <p className="subtle">{fault==='corrupt' ? '保存データが破損しているか、対応していない形式です。初期化すると元のデータを端末内に退避します。' : '保存済みの状態から再開するには、保存領域を使用できる状態にして再読み込みしてください。'}</p>
        <Primary onClick={restore}>再読み込み</Primary>
        {fault==='corrupt' && <Button onClick={()=>setConfirmation({title:'保存データを初期化しますか？',body:'この端末のゲームと登録済みポイントを初期化します。',action:clearCorruption})}>初期化</Button>}
      </section> : <p className="loading" role="status">読み込み中…</p>)}
      {store && screen==='home' && <>
        {game && <section className="resume">
          <div><p className="eyebrow">進行中のゲーム</p><h2>{gameInfo[game.kind].name}</h2>
            <p className="subtle">{phaseLabels[game.phase]}</p>
          </div>
          <Primary onClick={resumeGame}>再開する <ArrowRight size={18}/></Primary>
        </section>}
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow"><Sparkles size={15}/> KARAOKE PARTY GAME</p>
            <h1>UTAPA<span>!</span></h1>
            <p className="hero-tagline">歌って、競って、盛り上がれ。</p>
            <p className="hero-caption">スマホ1台を回せば、いつものカラオケがゲームになる。</p>
            <a className="button primary" href="#games"><Play size={17} fill="currentColor"/> ゲームを選ぶ</a>
          </div>
        </section>
        <section id="games" className="game-section">
          <div className="section-heading"><div><p className="eyebrow">GAME MODES</p><h2>ゲームを選ぶ</h2></div><span>スマホ1台でプレイ</span></div>
          <div className="game-grid">{games.map(game=>{
            const info=gameInfo[game];
            const Icon=gameIcons[game];
            return <button type="button" className={`game-card ${game}`} key={game} onClick={()=>select(game)} style={{'--card-accent':info.color} as CSSProperties}>
              <span className="game-watermark" aria-hidden="true"><Icon size={116} strokeWidth={0.75}/></span>
              <span className="game-icon"><Icon size={24}/></span>
              <span className="game-english">{info.english}</span>
              <strong>{info.name}</strong>
              <span className="game-description">{info.description}</span>
              <span className="game-footer"><span><Users size={14}/> {info.min}人〜</span><span className="card-arrow"><ArrowRight size={18}/></span></span>
            </button>;
          })}</div>
        </section>
        <button className="points-link" onClick={()=>navigate('points')}><span className="feature-icon"><Trophy size={23}/></span><span><strong>総合ポイント</strong><small>この端末のプレイヤーとスコア</small></span><ChevronRight size={21}/></button>
      </>}
      {store && screen==='points' && <div className="flow">
        {game && <Button onClick={resumeGame} className="quiet"><ArrowLeft size={17}/> ゲームに戻る</Button>}
        <Heading eyebrow="PLAYER POINTS" title="総合ポイント"><p className="subtle">{store.points ? 'ゲームで獲得したポイントを表示しています。' : 'ポイントOFF · 登録名と獲得済みポイントは保持されています。'}</p></Heading>
        <section className="panel stack">
          <Toggle checked={store.points} onChange={points=>commit(state=>({...state,points}))}>ポイントを加算する</Toggle>
          <form className="inline-form" onSubmit={e=>{e.preventDefault();addPlayer(name);setName('');}}>
            <input aria-label="プレイヤー名" placeholder="名前を追加" maxLength={30} value={name} onChange={e=>setName(e.target.value)}/><Button type="submit" disabled={!name.trim()}><UserPlus size={18}/> 追加</Button>
          </form>
          {!store.players.length && <p className="subtle">プレイヤーを追加すると、ここに総合ポイントが表示されます。</p>}
          <ol className="board">{[...store.players].sort((a,b)=>b.points-a.points).map(player=><li key={player.id}><strong>{labels.get(player.id)}</strong><span className="numeric">{player.points} <small>pt</small></span></li>)}</ol>
        </section>
        <section className="panel stack"><h2>データ管理</h2><div className="actions">
          <Button disabled={!store.players.length} onClick={()=>setConfirmation({title:'ポイントをゼロにしますか？',body:'登録名を残して、全員の総合ポイントを0に戻します。',action:()=>commit(state=>({...state,players:state.players.map(p=>({...p,points:0}))}))})}>ポイントをゼロにする</Button>
          <Button className="danger" disabled={!store.players.length} onClick={()=>setConfirmation({title:'全プレイヤーを削除しますか？',body:game ? '登録名とポイントを削除し、進行中のゲームも終了します。' : 'この端末の登録名とポイントを削除します。',action:()=>commit(state=>({...state,players:[],game:null}))})}>名前とポイントを全削除</Button>
        </div></section>
      </div>}
      {store && screen==='settings' && <fieldset className="flow" disabled={saving}>
        {game && <Button onClick={resumeGame} className="quiet"><ArrowLeft size={17}/> ゲームに戻る</Button>}
        <Heading eyebrow="PREFERENCES" title="設定"/>
        <section className="panel stack">
          <Toggle checked={store.points} onChange={points=>commit(state=>({...state,points}))}>ポイントを加算する</Toggle>
          <Toggle checked={store.sound} onChange={sound=>{commit(state=>({...state,sound}));if(sound) beep();}}>効果音</Toggle>
          <Toggle checked={store.motion} onChange={motion=>commit(state=>({...state,motion}))}>画面演出</Toggle>
        </section>
        {savingStatus}
        {game && 'roulette' in game && <RouletteBox game={game} update={(roulette,afterSave)=>update({...game,roulette},afterSave)} canDraw={game.phase==='songs' || game.phase==='song'} animate={animate}/>}
        <section className="panel stack"><h2><WifiOff size={19}/> オフラインプレイ</h2>
          <p role="status">{offlineMessages[offline.status]}</p>
          {offline.status==='unavailable' && process.env.NODE_ENV==='production' && <Button disabled={offline.repairing} onClick={offline.repair}>{offline.repairing ? '準備中…' : 'オフライン用ファイルを再取得'}</Button>}
          <p className="subtle">最初にオンラインで開いてください。端末の空き容量などにより、ブラウザがキャッシュを削除することがあります。</p>
        </section>
        <section className="panel stack"><h2>遊び方</h2>{games.map(game=><Button key={game} onClick={()=>setHelp({game,first:false})}><CircleHelp size={18}/>{gameInfo[game].name}</Button>)}</section>
      </fieldset>}
      {store && currentGame && <div className="game-toolbar"><span><MicMark/>{gameInfo[currentGame].name}</span><Button className="icon-button" aria-label="ルールを見る" onClick={()=>setHelp({game:currentGame,first:false})}><CircleHelp size={21}/></Button></div>}
      {store && screen==='setup' && <Setup key={kind} {...{kind,prior,labels}} players={store.players} add={addPlayer} back={()=>prior ? resumeGame() : navigate('home')} launch={game=>{
        if (!saving) commit(state=>saveGame(state,game),()=>setScreen('play'));
      }}/>}
      {store && screen!=='settings' && savingStatus}
      {store && screen==='play' && game && !(saving && secretPhases.includes(game.phase)) && <fieldset className="flow" disabled={saving} key={game.id}>
        {game.kind==='blackjack' && <BlackjackPlay labels={labels} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
        {game.kind==='prediction' && <PredictionPlay labels={labels} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
        {game.kind==='wolf' && <WolfPlay labels={labels} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
      </fieldset>}
    </main>
    <footer className="footer"><span>UTAPA!</span><small>ウタパ！ · カラオケパーティーゲーム</small></footer>
    {help && <Tutorial game={help.game} close={closeHelp} onStart={help.first ? closeHelp : undefined}/>}
    {confirmation && <Sheet title={confirmation.title} close={()=>setConfirmation(undefined)}>
      <p>{confirmation.body}</p><div className="actions"><Button onClick={()=>setConfirmation(undefined)}>キャンセル</Button>
        <Primary onClick={()=>{confirmation.action();setConfirmation(undefined);}}>確定する</Primary></div>
    </Sheet>}
  </div>;
}
