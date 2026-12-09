'use client';

import { ArrowLeft, ArrowRight, ChevronRight, CircleHelp, House, Play, Settings2, Sparkles, Trophy, UserPlus, Users, WifiOff } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { gameInfo, games, type Game } from '../lib/catalog';
import { newId } from '../lib/id';
import { decode, type Session, type Store } from '../lib/model';
import { saveGame, startGame } from '../lib/rules';
import { BlackjackPlay, PredictionPlay, RouletteBox, WolfPlay, beep, prepareSound } from './play';
import Setup from './setup';
import { Button, Heading, MicMark, Primary, Sheet, Toggle, Tutorial, gameIcons } from './ui';

const storageKey = 'utapa:v1';
type Screen = 'home'|'play'|'points'|'settings'|'setup';
type Confirmation = {title:string; body:string; action:()=>void};

async function offlineReady(version:string | null) {
  const cache = await caches.open('utapa-shell-'+version);
  const marker = await cache.match('/__utapa_ready__');
  const assets: string[] = marker ? await marker.json() : [];
  return assets.length>0 && (await Promise.all(assets.map(asset=>cache.match(asset)))).every(Boolean);
}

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
  const [repairing,setRepairing] = useState(false);
  const [pwa,setPwa] = useState<'loading'|'ready'|'unavailable'>('loading');
  const [name,setName] = useState('');
  const handle = useRef<Store | null>(null);
  const queue = useRef(Promise.resolve());
  const epoch = useRef(0);
  const systemReduced = useReducedMotion();
  const phase = store?.game?.phase;
  const cursor = store?.game?.cursor;

  useEffect(()=>{
    function load() {
      epoch.current++;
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
    if (process.env.NODE_ENV!=='production' || !('serviceWorker' in navigator)) {
      const frame = requestAnimationFrame(()=>setPwa('unavailable'));
      return ()=>cancelAnimationFrame(frame);
    }
    let mounted=true;
    const verify = async () => {
      try {
        const controller = navigator.serviceWorker.controller;
        if (!controller) return;
        const version = new URL(controller.scriptURL).searchParams.get('v');
        const ready = await offlineReady(version);
        if (mounted) setPwa(ready ? 'ready' : 'unavailable');
      } catch {
        if (mounted) setPwa('unavailable');
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange',verify);
    void navigator.serviceWorker.register('/sw.js?v='+process.env.NEXT_PUBLIC_CACHE_VERSION).then(registration=>{
      if (registration.active) void verify();
      return navigator.serviceWorker.ready.then(verify);
    }).catch(()=>{if(mounted) setPwa('unavailable');});
    return ()=>{
      mounted=false;
      navigator.serviceWorker.removeEventListener('controllerchange',verify);
    };
  },[]);

  useEffect(()=>{
    const frame = requestAnimationFrame(()=>{
      window.scrollTo({top:0,behavior:'instant'});
      if (screen==='play' && !document.querySelector('dialog[open]')) document.querySelector<HTMLElement>('main h1')?.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[screen,store?.game?.id,phase,cursor]);

  function commit(transform:(state:Store)=>Store, afterSave?:()=>void) {
    const previous=handle.current;
    if (!previous) return false;
    const changed=transform(previous);
    if (changed===previous) return false;
    const next={...changed,revision:newId()};
    const generation=epoch.current;
    handle.current=next;
    if (afterSave) setSaving(true);
    else setStore(next);
    const write=()=>{
      if (epoch.current!==generation) return;
      const current=decode(localStorage.getItem(storageKey));
      if (current.revision!==previous.revision) {
        epoch.current++;
        handle.current=current;
        setStore(current);
        setSaving(false);
        setScreen('home');
        setNotice('別のタブで保存が更新されたため、最新の状態を表示しました。');
        return;
      }
      localStorage.setItem(storageKey,JSON.stringify(next));
      if (afterSave) {
        if (handle.current===next) setStore(next);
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
    if (saving) return;
    setNotice('');
    if (screen==='play' && store?.game) {
      if (destination==='settings' || destination==='points') {
        setScreen(destination);
        return;
      }
      setConfirmation({title:'ゲームを終了しますか？',body:'進行中のゲームを終了します。確定済みのポイントは残ります。',action:()=>{
        commit(state=>({...state,game:null}));
        setScreen(destination);
      }});
      return;
    }
    setScreen(destination);
  }

  function select(game:Game) {
    if (!store) return;
    if (store.game) {
      setConfirmation({title:'新しいゲームを始めますか？',body:'いま保存されているゲームを終了します。確定済みのポイントは残ります。',action:()=>{
        commit(state=>({...state,game:null}));
        openSetup(game);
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

  async function repairOffline() {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) {
      restore();
      return;
    }
    setRepairing(true);
    const port = new MessageChannel();
    try {
      await new Promise<void>((resolve,reject)=>{
        const timeout = window.setTimeout(()=>reject(new Error('Cache repair expired')),15_000);
        port.port1.onmessage = event=>{
          clearTimeout(timeout);
          if (event.data===true) resolve();
          else reject(new Error('Cache repair failed'));
        };
        controller.postMessage('repair', [port.port2]);
      });
      const version = new URL(controller.scriptURL).searchParams.get('v');
      setPwa(await offlineReady(version) ? 'ready' : 'unavailable');
    } catch {
      setNotice('オフライン用ファイルを取得できませんでした。オンライン接続を確認してください。');
    } finally {
      port.port1.close();
      setRepairing(false);
    }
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
    commit(state=>state.game===game ? saveGame(state,startGame(game.kind,game.units,game.participants,game.config,'roulette' in game ? game.roulette : undefined)) : state);
  }

  function home() { navigate('home'); }

  function resumeGame() {
    if (store?.sound) prepareSound();
    setScreen('play');
  }

  function update(next:Session) {
    const result=next.phase==='result' && game?.phase!=='result';
    const privateStep=game && ['roles','decide','predict','vote','runoff'].includes(game.phase)
      && (game.phase!==next.phase || game.cursor!==next.cursor);
    if (result && store?.sound) prepareSound();
    commit(state=>state.game===game && next!==game ? saveGame(state,next) : state,
      privateStep || result ? ()=>{if(result && store?.sound) beep();} : undefined);

  }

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
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow"><Sparkles size={15}/> KARAOKE PARTY GAME</p>
            <h1>UTAPA<span>!</span></h1>
            <p className="hero-tagline">歌って、競って、盛り上がれ。</p>
            <p className="hero-caption">スマホ1台を回せば、いつものカラオケがゲームになる。</p>
            <a className="button primary" href="#games"><Play size={17} fill="currentColor"/> ゲームを選ぶ</a>
          </div>
        </section>
        {game && <section className="resume"><div><p className="eyebrow">進行中のゲーム</p><h2>{gameInfo[game.kind].name}</h2></div><Primary onClick={resumeGame}>再開する <ArrowRight size={18}/></Primary></section>}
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
          <ol className="board">{[...store.players].sort((a,b)=>b.points-a.points).map(player=><li key={player.id}><strong>{player.name}</strong><span className="numeric">{player.points} <small>pt</small></span></li>)}</ol>
        </section>
        <section className="panel stack"><h2>データ管理</h2><div className="actions">
          <Button disabled={!store.players.length} onClick={()=>setConfirmation({title:'ポイントをゼロにしますか？',body:'登録名を残して、全員の総合ポイントを0に戻します。',action:()=>commit(state=>({...state,players:state.players.map(p=>({...p,points:0}))}))})}>ポイントをゼロにする</Button>
          <Button className="danger" disabled={!store.players.length} onClick={()=>setConfirmation({title:'全プレイヤーを削除しますか？',body:game ? '登録名とポイントを削除し、進行中のゲームも終了します。' : 'この端末の登録名とポイントを削除します。',action:()=>commit(state=>({...state,players:[],game:null}))})}>名前とポイントを全削除</Button>
        </div></section>
      </div>}
      {store && screen==='settings' && <div className="flow">
        {game && <Button onClick={resumeGame} className="quiet"><ArrowLeft size={17}/> ゲームに戻る</Button>}
        <Heading eyebrow="PREFERENCES" title="設定"/>
        <section className="panel stack">
          <Toggle checked={store.points} onChange={points=>commit(state=>({...state,points}))}>ポイントを加算する</Toggle>
          <Toggle checked={store.sound} onChange={sound=>{commit(state=>({...state,sound}));if(sound) beep();}}>効果音</Toggle>
          <Toggle checked={store.motion} onChange={motion=>commit(state=>({...state,motion}))}>画面演出</Toggle>
        </section>
        {game && 'roulette' in game && <RouletteBox game={game} update={roulette=>update({...game,roulette})} canDraw={game.phase==='songs' || game.phase==='song'} animate={animate}/>}
        <section className="panel stack"><h2><WifiOff size={19}/> オフラインプレイ</h2>
          <p role="status">{pwa==='ready' ? 'オフラインで遊べます。' : pwa==='loading' ? '必要なファイルを準備中です。' : 'オフラインの準備ができていません。公開版をオンラインで開いてください。'}</p>
          {pwa==='unavailable' && process.env.NODE_ENV==='production' && <Button disabled={repairing} onClick={()=>void repairOffline()}>{repairing ? '準備中…' : 'オフライン用ファイルを再取得'}</Button>}
          <p className="subtle">最初にオンラインで開いてください。端末の空き容量などにより、ブラウザがキャッシュを削除することがあります。</p>
        </section>
        <section className="panel stack"><h2>遊び方</h2>{games.map(game=><Button key={game} onClick={()=>setHelp({game,first:false})}><CircleHelp size={18}/>{gameInfo[game].name}</Button>)}</section>
      </div>}
      {store && currentGame && <div className="game-toolbar"><span><MicMark/>{gameInfo[currentGame].name}</span><Button className="icon-button" aria-label="ルールを見る" onClick={()=>setHelp({game:currentGame,first:false})}><CircleHelp size={21}/></Button></div>}
      {store && screen==='setup' && <Setup key={kind} {...{kind,prior}} players={store.players} add={addPlayer} back={()=>setScreen(prior ? 'play' : 'home')} launch={game=>{
        commit(state=>saveGame(state,game));
        setScreen('play');
      }}/>}
      {store && screen==='play' && saving && <p className="loading" role="status">保存中…</p>}
      {store && screen==='play' && game && !saving && <div className="flow" key={game.id}>
        {game.kind==='blackjack' && <BlackjackPlay players={store.players} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
        {game.kind==='prediction' && <PredictionPlay players={store.players} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
        {game.kind==='wolf' && <WolfPlay players={store.players} sound={store.sound} {...{game,update,animate,home,replay,configure}}/>}
      </div>}
    </main>
    <footer className="footer"><span>UTAPA!</span><small>ウタパ！ · カラオケパーティーゲーム</small></footer>
    {help && <Tutorial game={help.game} close={closeHelp} onStart={help.first ? closeHelp : undefined}/>}
    {confirmation && <Sheet title={confirmation.title} close={()=>setConfirmation(undefined)}>
      <p>{confirmation.body}</p><div className="actions"><Button onClick={()=>setConfirmation(undefined)}>キャンセル</Button>
        <Primary onClick={()=>{confirmation.action();setConfirmation(undefined);}}>確定する</Primary></div>
    </Sheet>}
  </div>;
}
