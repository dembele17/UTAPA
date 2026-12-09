import { expect, test, type Page } from '@playwright/test';
import { defaults, initial, type Blackjack, type Prediction, type Session, type Store, type Wolf } from '../lib/model';
import { group, resultPoints, startGame } from '../lib/rules';

const roster=['アキ','フユ','ナツ'].map((name,i)=>({name,id:`qa-${i}`,points:i===0 ? 10 : 0}));

function game(kind:Session['kind'], count=3) {
  const members=roster.slice(0,count);
  return startGame(kind,group(members,0),members.map(p=>p.id),defaults);
}
async function stored(page:Page):Promise<Store> {
  return page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!));
}
async function seed(page:Page, game:Session) {
  const raw=JSON.stringify({...initial,revision:'round02',players:roster,game});
  await page.goto('/');
  await page.evaluate(raw=>localStorage.setItem('utapa:v1',raw),raw);
  await page.reload();
  return raw;
}
async function resume(page:Page) {
  await page.getByRole('button',{name:'再開する'}).click();
}
async function holdLock(page:Page) {
  await page.goto('/');
  await page.evaluate(()=>new Promise<void>(resolve=>{
    void navigator.locks.request('utapa:v1',()=>new Promise<void>(release=>{
      document.addEventListener('qa-release',()=>release(),{once:true});
      resolve();
    }));
  }));
  return ()=>page.evaluate(()=>document.dispatchEvent(new Event('qa-release')));
}

test('inconsistent totals and runoff saves use the existing recovery flow before rendering',async ({page})=>{
  const exceptions:string[]=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  for (const damaged of [
    {...game('blackjack',1) as Blackjack,phase:'totals' as const,scores:[]},
    {...game('wolf') as Wolf,phase:'runoff' as const,ballots:[],candidates:[]},
  ]) {
    const raw=await seed(page,damaged);
    await expect(page.getByRole('heading',{name:'保存データを開けません'})).toBeVisible();
    await expect(page.getByRole('button',{name:'再開する'})).toHaveCount(0);
    await page.getByRole('button',{name:'初期化',exact:true}).click();
    await page.getByRole('button',{name:'キャンセル'}).click();
    expect(await page.evaluate(()=>localStorage.getItem('utapa:v1'))).toBe(raw);
    await page.getByRole('button',{name:'初期化',exact:true}).click();
    await page.getByRole('button',{name:'確定する'}).click();
    await expect(page.getByRole('heading',{name:'UTAPA!'})).toBeVisible();
    expect(await page.evaluate(()=>localStorage.getItem('utapa:recovery'))).toBe(raw);
  }
  expect(exceptions).toEqual([]);
});

test('valid old totals with an invalid second draft can be corrected',async ({page})=>{
  await seed(page,{...game('blackjack',2) as Blackjack,phase:'totals',turn:1,scores:['87','xx']});
  await resume(page);
  const confirm=page.getByRole('button',{name:'採点を確定し、秘密選択へ'});
  await expect(confirm).toBeDisabled();
  await page.getByText('採点を修正',{exact:true}).click();
  await page.getByRole('textbox',{name:'フユ'}).fill('89');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByRole('heading',{name:'アキ さん'})).toBeVisible();
  expect((await stored(page)).game).toMatchObject({phase:'decide',scores:['87','89']});
});

test('a real runoff restores the second voter and finishes with the saved votes and points',async ({page})=>{
  await seed(page,{...game('wolf') as Wolf,phase:'vote',values:{score:'85',scoop:'10',kobushi:'5',vibrato:'5'}});
  await resume(page);
  for (const round of [0,1]) {
    for (const [i,name] of ['フユ','ナツ','アキ'].entries()) {
      await page.getByRole('button',{name:'投票画面を開く'}).click();
      await page.getByRole('button',{name,exact:true}).click();
      await page.getByRole('button',{name:'投票を確定'}).click();
      if (round===1 && i===0) {
        await expect(page.getByRole('heading',{name:'フユ さん'})).toBeVisible();
        await page.reload();
        await resume(page);
        await expect(page.getByRole('heading',{name:'フユ さん'})).toBeVisible();
        await expect(page.locator('.choices button')).toHaveCount(0);
      }
    }
  }
  await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
  const final=await stored(page);
  const outcome=final.game as Wolf;
  const order=['qa-1','qa-2','qa-0'];
  expect(outcome.ballots).toEqual([order,order]);
  expect(final.players.map(p=>p.points)).toEqual(roster.map(p=>p.points+resultPoints(outcome)[p.id]));
});

for (const width of [320,390]) {
  test(`score transitions wait for storage and survive reload at ${width}px`,async ({page,context})=>{
    await page.setViewportSize({width,height:720});
    await seed(page,{...game('blackjack',2) as Blackjack,scoreInput:'87'});
    await resume(page);
    const other=await context.newPage();
    const release=await holdLock(other);
    const submit=page.getByRole('button',{name:'採点を入力'});
    await submit.click();
    await expect(page.getByRole('status')).toHaveText('保存中…');
    await expect(submit).toBeDisabled();
    expect((await stored(page)).game).toMatchObject({phase:'songs',turn:0,scoreInput:'87'});
    await release();
    await expect(page.getByRole('heading',{name:'フユ'})).toBeVisible();
    expect((await stored(page)).game).toMatchObject({phase:'songs',turn:1,scores:['87']});
    await page.reload();
    await resume(page);
    await expect(page.getByRole('heading',{name:'フユ'})).toBeVisible();
    await page.getByRole('textbox',{name:'採点スコア'}).fill('89');
    await expect.poll(async()=>(await stored(page)).game).toMatchObject({scoreInput:'89'});
    const releaseAgain=await holdLock(other);
    await submit.click();
    await expect(page.getByRole('status')).toHaveText('保存中…');
    await expect(page.getByRole('heading',{name:'ラウンドの合計'})).toHaveCount(0);
    if (width===320) {
      await page.reload();
      await resume(page);
      await expect(page.getByRole('textbox',{name:'採点スコア'})).toHaveValue('89');
      await releaseAgain();
      await submit.click();
    } else await releaseAgain();
    await expect(page.getByRole('heading',{name:'ラウンドの合計'})).toBeVisible();
    expect((await stored(page)).game).toMatchObject({phase:'totals',scores:['87','89']});
    await page.reload();
    await resume(page);
    await expect(page.getByRole('heading',{name:'ラウンドの合計'})).toBeVisible();
  });
}

test('the next prediction song and wolf discussion wait until their saved transition',async ({page,context})=>{
  const other=await context.newPage();
  for (const [prior,button,expected] of [
    [{...game('prediction',2) as Prediction,phase:'result',applied:'already',actual:87_000},'次の歌唱者','歌唱者と選曲'],
    [{...game('wolf') as Wolf,phase:'sing',values:{score:'85',scoop:'10',kobushi:'5',vibrato:'5'}},'採点を確定し、議論へ','議論タイム'],
  ] as const) {
    await seed(page,prior);
    await resume(page);
    const release=await holdLock(other);
    await page.getByRole('button',{name:button}).click();
    await expect(page.getByRole('status')).toHaveText('保存中…');
    expect((await stored(page)).game?.phase).toBe(prior.phase);
    await release();
    await expect(page.getByRole('heading',{name:expected,exact:true})).toBeVisible();
    const committed=(await stored(page)).game;
    await page.reload();
    await resume(page);
    await expect(page.getByRole('heading',{name:expected,exact:true})).toBeVisible();
    expect((await stored(page)).game).toEqual(committed);
  }
});

test('an edited custom deck keeps its draw through toggles, category change and the next song',async ({page})=>{
  await page.addInitScript(()=>{Math.random=()=>0;});
  const prediction=game('prediction',1) as Prediction;
  await seed(page,{...prediction,roulette:{...prediction.roulette,enabled:true,category:'カスタム',custom:['A候補','B候補']}});
  await resume(page);
  const draw=page.getByRole('button',{name:'抽選する'});
  await draw.click();
  await expect(page.locator('.draw')).toHaveText('A候補');
  await page.getByText('カスタム候補を編集').click();
  await page.getByRole('textbox',{name:'1行に1候補'}).fill('A候補\nB候補\nC候補');
  await page.getByRole('button',{name:'候補を保存'}).click();
  await page.getByLabel('カテゴリ').selectOption('年代');
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).uncheck();
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).check();
  await page.getByLabel('カテゴリ').selectOption('カスタム');
  await page.reload();
  await resume(page);
  await expect(page.locator('.draw')).toHaveText('A候補');
  for (const next of ['B候補','C候補','A候補']) {
    await page.getByRole('button',{name:'参加しない'}).click();
    await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
    await page.getByRole('button',{name:'採点を確定し、予想を公開'}).click();
    await page.getByRole('button',{name:'次の歌唱者'}).click();
    await draw.click();
    await expect(page.locator('.draw')).toHaveText(next);
  }
});

test('blackjack locks the edited custom draw for each configured singer or round',async ({page})=>{
  await page.addInitScript(()=>{Math.random=()=>0;});
  for (const mode of ['singer','round'] as const) {
    const blackjack=game('blackjack',2) as Blackjack;
    await seed(page,{...blackjack,roulette:{...blackjack.roulette,enabled:true,category:'カスタム',mode,custom:['A','B']}});
    await resume(page);
    await page.getByRole('button',{name:'抽選する'}).click();
    await expect(page.locator('.draw')).toHaveText('A');
    await page.getByText('カスタム候補を編集').click();
    await page.getByRole('textbox',{name:'1行に1候補'}).fill('A\nB\nC');
    await page.getByRole('button',{name:'候補を保存'}).click();
    await page.reload();
    await resume(page);
    await expect(page.locator('.draw')).toHaveText('A');
    await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
    await page.getByRole('button',{name:'採点を入力'}).click();
    await expect(page.getByRole('heading',{name:'フユ'})).toBeVisible();
    if (mode==='singer') {
      await page.getByRole('button',{name:'抽選する'}).click();
      await expect(page.locator('.draw')).toHaveText('B');
    } else {
      await expect(page.getByRole('button',{name:'抽選する'})).toHaveCount(0);
      await expect(page.locator('.draw')).toHaveText('A');
    }
  }
});
