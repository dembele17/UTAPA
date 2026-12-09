import { expect, test, type Locator, type Page } from '@playwright/test';
import { defaults, initial, type Blackjack, type Player, type Prediction, type Session, type Wolf } from '../lib/model';
import { beginDecisions, group, openPrediction, predict, saveGame, startGame, vote } from '../lib/rules';

const players:Player[]=Array.from({length:24},(_,index)=>({
  id:`p${index+1}`,name:`参加者${index+1}`,points:0,
}));

async function seed(page:Page, game:Session) {
  await page.goto('/');
  const store=saveGame({...initial,players,revision:'ux-case'},game);
  await page.evaluate(raw=>localStorage.setItem('utapa:v1',JSON.stringify(raw)),store);
  await page.reload();
}
async function resume(page:Page) {
  await page.getByRole('button',{name:'再開する'}).click();
}
function session(kind:Session['kind'], count:number) {
  const selected=players.slice(0,count);
  return startGame(kind,group(selected,0),selected.map(p=>p.id),defaults);
}
async function height(locator:Locator) {
  return (await locator.boundingBox())?.height ?? 0;
}

for (const width of [320,390]) {
  test(`24-person ballots and result actions fit a ${width}px phone viewport`,async ({page})=>{
    await page.setViewportSize({width,height:720});
    const wolf={...session('wolf',24) as Wolf,phase:'vote' as const,values:{score:'85',scoop:'10',kobushi:'5',vibrato:'5'}};
    await seed(page,wolf);
    await resume(page);
    await expect(page.getByText('1 / 24人',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'投票画面を開く'}).click();
    const options=page.getByRole('group',{name:'投票候補'});
    await expect(options.getByRole('button')).toHaveCount(23);
    expect(await options.evaluate(el=>el.scrollHeight)).toBeGreaterThan(await height(options));
    const confirm=page.getByRole('button',{name:'投票を確定'});
    await expect(confirm).toBeInViewport({ratio:1});
    await options.getByRole('button',{name:'参加者24',exact:true}).click();
    await expect(page.getByText('選択中 · 参加者24')).toBeInViewport();
    await expect(confirm).toBeInViewport({ratio:1});
    await confirm.click();
    await expect(page.getByRole('heading',{name:'参加者2 さん'})).toBeVisible();
    await expect(page.getByText('選択中 · 参加者24')).toHaveCount(0);

    let result=wolf as Wolf;
    for (const round of [0,1]) {
      for (let index=0;index<players.length;index++) {
        result=vote(result,players[(index+1)%players.length].id);
      }
      expect(result.phase).toBe(round===0 ? 'runoff' : 'result');
    }
    await seed(page,result);
    await resume(page);
    await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
    await expect(page.getByText('1人あたり',{exact:false})).toHaveCount(2);
    const details=page.getByText('投票の内訳',{exact:true});
    const replay=page.getByRole('button',{name:'再戦'});
    await expect(replay).toBeInViewport();
    const closedHeight=await page.evaluate(()=>document.documentElement.scrollHeight);
    await expect(page.getByRole('heading',{name:'初回投票'})).toHaveCount(0);
    await details.click();
    await expect(page.getByRole('heading',{name:'初回投票'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'決選投票'})).toBeVisible();
    await expect(page.locator('.vote-details li')).toHaveCount(48);
    expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeGreaterThan(closedHeight+1500);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('handoff progress covers roles, predictions and blackjack choices without auto-opening secrets',async ({page})=>{
  await seed(page,{...session('wolf',6) as Wolf,cursor:1});
  // Create a same-document history entry, then open a card above it.
  await page.evaluate(()=>{location.hash='games';});
  await resume(page);
  await expect(page.getByText('2 / 6人',{exact:true})).toBeVisible();
  const open=page.getByRole('button',{name:'役職カードを開く'});
  await open.click();
  const role=page.getByRole('heading',{name:/あなたは/});
  await expect(role).toBeVisible();
  await page.goBack();
  await expect(role).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'参加者2 さん'})).toBeFocused();
  await open.click();
  await page.goForward();
  await expect(role).toHaveCount(0);
  await open.click();
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(role).toHaveCount(0);
  await expect(open).toBeVisible();

  const teams=group(players.slice(0,6),2,()=>0);
  const prediction=startGame('prediction',teams,players.slice(0,6).map(p=>p.id),{...defaults,team:true}) as Prediction;
  await seed(page,predict(openPrediction(prediction,true),86_000));
  await resume(page);
  await expect(page.getByRole('heading',{name:'チーム 2 さん'})).toBeVisible();
  await expect(page.getByText('2 / 2組',{exact:true})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'予想スコア'})).toHaveCount(0);

  const blackjack=beginDecisions({...session('blackjack',6) as Blackjack,scores:Array(6).fill('87')});
  await seed(page,blackjack);
  await resume(page);
  await expect(page.getByText('1 / 6人',{exact:true})).toBeVisible();
  const choice=page.getByRole('button',{name:'選択画面を開く'});
  const board=page.locator('.board');
  expect((await choice.boundingBox())!.y).toBeLessThan((await board.boundingBox())!.y);
  await expect(page.getByRole('button',{name:'HIT · 続ける'})).toHaveCount(0);
});

test('resume and next song are above details, with contextual points and readable phone navigation',async ({page})=>{
  await page.setViewportSize({width:320,height:720});
  const prediction=session('prediction',24) as Prediction;
  const entered=openPrediction(prediction,true);
  const allGuesses=entered.voters.reduce((game,_,i)=>predict(game,i===1 ? 90_000 : 80_000),entered);
  const result={...allGuesses,actual:90_000,phase:'result' as const};
  await seed(page,result);
  const brand=page.getByRole('button',{name:'ウタパ！ ホーム'});
  expect(await height(brand)).toBeGreaterThanOrEqual(44);
  const nav=page.getByRole('navigation');
  for (const name of ['ホーム','設定','ポイント']) {
    const link=nav.getByRole('button',{name,exact:true});
    await expect(link.getByText(name,{exact:true})).toBeVisible();
    expect(await height(link)).toBeGreaterThanOrEqual(44);
  }
  await expect(nav.getByRole('button',{name:'設定'})).toBeVisible();
  await nav.getByRole('button',{name:'設定'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'設定'})).toBeVisible();
  // Reload is the session's ordinary path back to the resume state.
  await page.reload();
  const resumeCard=page.locator('.resume');
  await expect(resumeCard).toContainText('採点予想');
  await expect(resumeCard).toContainText('結果');
  expect((await resumeCard.boundingBox())!.y).toBeLessThan((await page.locator('.hero').boundingBox())!.y);
  await resume(page);
  const next=page.getByRole('button',{name:'次の歌唱者'});
  await expect(next).toBeInViewport({ratio:1});
  await expect(page.locator('.awards li').filter({hasText:'参加者1'})).toContainText('歌唱側が予想に参加して敗北したため');
  await expect(page.locator('.awards li').filter({hasText:'参加者2'})).toContainText('誤差が最小のため');
  await next.click();
  await expect(page.getByRole('heading',{name:'参加者2'})).toBeVisible();

  await seed(page,session('blackjack',3));
  await resume(page);
  await expect(page.getByText('例　87.352点 → 加算は7')).toBeVisible();
  await page.getByRole('textbox',{name:'採点スコア'}).fill('87.352');
  await page.getByRole('button',{name:'採点を入力'}).click();
  await expect(page.getByRole('heading',{name:'参加者2'})).toBeVisible();
  await expect(page.getByText('例　87.352点 → 加算は7')).toHaveCount(0);
});

test('long roulette text has a short preview and preserves its full, locked value',async ({page})=>{
  await page.setViewportSize({width:320,height:720});
  const value='🎶'.repeat(1500);
  const blackjack=session('blackjack',3) as Blackjack;
  await seed(page,{...blackjack,roulette:{...blackjack.roulette,enabled:true,category:'カスタム',custom:[value]}});
  await resume(page);
  await page.getByRole('button',{name:'抽選する'}).click();
  const expand=page.getByRole('button',{name:'候補の全文を表示'});
  await expect(expand).toBeVisible();
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:720});
    await expect(expand).toHaveAttribute('aria-expanded','false');
    expect(await height(page.locator('.draw'))).toBeLessThan(135);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expand.click();
  const full=page.locator('.draw-full');
  await expect(full).toHaveText(value);
  expect(await full.evaluate(el=>el.scrollHeight)).toBeGreaterThan(await height(full));
  await page.getByRole('button',{name:'候補の全文を閉じる'}).click();
  await expect(expand).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(expand).toBeVisible();
  await expect(page.getByRole('button',{name:'抽選する'})).toHaveCount(0);
});
