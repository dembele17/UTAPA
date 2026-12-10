'use client';

import { ArrowRight, CircleHelp, LockKeyhole, Mic2, ScanLine, Spade, Users, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { gameInfo, rouletteTitleRule, type Game } from '../lib/catalog';
import { normalizeNumericInput, readNumericInput } from '../lib/rules';

export const gameIcons = {blackjack:Spade,prediction:ScanLine,wolf:Users};

export function Button({className='',...props}: ComponentProps<'button'>) {
  return <button type="button" {...props} className={`button ${className}`}/>;
}
export function Primary({children,...props}: ComponentProps<'button'>) {
  return <Button {...props} className={`primary ${props.className ?? ''}`}>{children}</Button>;
}
export function Toggle({checked,onChange,children}: {checked:boolean,onChange:(state:boolean)=>void,children:ReactNode}) {
  return <label className="toggle"><span>{children}</span><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><i aria-hidden="true"/></label>;
}
export function Heading({eyebrow,title,children}: {eyebrow?:string,title:string,children?:ReactNode}) {
  return <div className="heading">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 tabIndex={-1}>{title}</h1>{children}</div>;
}
export function Sheet({title,close,children}: {title:string,close:()=>void,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  },[]);
  return <dialog ref={ref} aria-label={title} onCancel={event=>{event.preventDefault();close();}}>
    <div className="sheet-heading"><h2>{title}</h2><Button aria-label="閉じる" className="icon-button" onClick={close}><X size={20}/></Button></div>
    {children}
  </dialog>;
}
export function Tutorial({game,close,onStart}: {game:Game,close:()=>void,onStart?:()=>void}) {
  return <Sheet title={gameInfo[game].name} close={close}>
    <p className="eyebrow"><CircleHelp size={15}/> 遊び方</p>
    <ol className="steps">{gameInfo[game].rules.map(rule=><li key={rule}>{rule}</li>)}</ol>
    {game!=='wolf' && <section className="stack"><h3>選曲ルーレット</h3><p className="subtle">{rouletteTitleRule}</p></section>}
    {onStart && <div className="actions"><Primary onClick={onStart}>わかった <ArrowRight size={17}/></Primary><Button onClick={onStart}>スキップ</Button></div>}
  </Sheet>;
}

type HandoffProgress = {index:number; total:number; team?:boolean};

export function Secret({name,title,children,animate,progress,flip=false,headingLevel=1}: {
  name:string,title:string,children:ReactNode,animate:boolean,progress:HandoffProgress,flip?:boolean,headingLevel?:1|2;
}) {
  const [open,setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const HandoffHeading = headingLevel===2 ? 'h2' : 'h1';
  useEffect(()=>{
    if (!document.hidden) panel.current?.querySelector<HTMLElement>('[data-secret-heading]')?.focus({preventScroll:true});
  },[open]);
  useEffect(()=>{
    function hide() { setOpen(false); }
    document.addEventListener('visibilitychange',hide);
    const events = ['pagehide','pageshow','popstate','hashchange'];
    events.forEach(event=>window.addEventListener(event,hide));
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      events.forEach(event=>window.removeEventListener(event,hide));
    };
  },[]);
  const position = <span className="handoff-progress">{progress.index+1} / {progress.total}{progress.team ? '組' : '人'}</span>;
  if (!open) return <section ref={panel} className="secret panel">
    <span className="feature-icon"><LockKeyhole size={26}/></span>
    <div className="handoff-meta"><p className="eyebrow">秘密の受け渡し</p>{position}</div>
    <HandoffHeading className="secret-title" data-secret-heading tabIndex={-1}>{name} さん</HandoffHeading>
    <p>端末を受け取ったら、周りから画面を隠して開いてください。</p>
    <Primary onClick={()=>setOpen(true)}>{title} <ArrowRight size={17}/></Primary>
  </section>;
  return <motion.section ref={panel} className="secret panel" initial={animate ? (flip ? {rotateY:82,opacity:0} : {opacity:0}) : false} animate={{rotateY:0,opacity:1}}>
    <div className="handoff-meta"><p className="eyebrow"><LockKeyhole size={15}/> {name} さんだけに表示</p>{position}</div>
    {children}
    <Button onClick={()=>setOpen(false)}>画面を隠す</Button>
  </motion.section>;
}

export function ScoreField({value,change,label='採点スコア',integer=false,guess=false}: {
  value:string,change:(value:string)=>void,label?:string,integer?:boolean,guess?:boolean;
}) {
  const id = useId();
  const [blurred,setBlurred] = useState(false);
  const digits = guess ? 1 : 3;
  const {error} = readNumericInput(value,integer ? undefined : digits);
  const messages = {
    empty:'値を入力してください。',
    format:integer ? '回数は整数で入力してください。' : '得点は数字で入力してください（例 87.3）。',
    precision:`小数第${digits}位まで入力できます。`,
    range:integer ? '回数は0以上の入力可能な整数にしてください。' : '得点は0〜100点で入力してください。',
  };
  const message = error && (value.length>0 || blurred) ? messages[error] : undefined;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input id={id} autoComplete="off" inputMode={integer ? 'numeric' : 'decimal'}
      placeholder={integer ? '0' : guess ? '87.3' : '87.352'} value={value} maxLength={32}
      aria-invalid={message ? true : undefined} aria-describedby={message ? `${id}-error` : undefined}
      onBlur={()=>setBlurred(true)} onChange={e=>change(normalizeNumericInput(e.target.value))}/>
    {message && <small id={`${id}-error`} className="field-error">{message}</small>}
  </div>;
}

export function PointsNumber({amount,animate}: {amount:number,animate:boolean}) {
  const [display,setDisplay] = useState(animate ? 0 : amount);
  useEffect(()=>{
    if (!animate) return;
    const start = performance.now();
    let frame: number;
    function step(now:number) {
      const ratio = Math.min(1,(now-start)/450);
      setDisplay(Math.round(amount*ratio));
      if (ratio<1) frame=requestAnimationFrame(step);
    }
    frame=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(frame);
  },[amount,animate]);
  const value = animate ? display : amount;
  return <strong>{value > 0 && '+'}{value} <small>pt</small></strong>;
}

export function Confetti({show}: {show:boolean}) {
  if (!show) return null;
  return <div className="confetti" aria-hidden="true">{Array.from({length:24},(_,index)=><i key={index} style={{left:`${index*4.2}%`,background:['#fbbf24','#a78bfa','#38bdf8','#fb7185'][index%4],animationDelay:`${(index%5)*0.09}s`}}/>)}</div>;
}

export function MicMark() {
  return <span className="brand-mark"><Mic2 size={19} strokeWidth={2.5}/></span>;
}
