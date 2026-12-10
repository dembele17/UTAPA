import { expect, test, type Page } from '@playwright/test';
import { defaults, initial, type Prediction, type Session, type Store, type Wolf } from '../lib/model';
import { group, startGame } from '../lib/rules';

const players=['QA-A','QA-B','QA-C'].map((name,index)=>({id:`qa-${index}`,name,points:index===0 ? 10 : 0}));
const participants=players.map(player=>player.id);
const units=group(players,0);
const [a,b]=participants;
const priorVote:Wolf={
  ...startGame('wolf',units,participants,{...defaults,metrics:['score'],timer:false}) as Wolf,
  phase:'vote',cursor:1,ballots:[[b]],wolves:[a],values:{score:'85.000'},
  missions:{
    citizen:{metric:'score',condition:'eq',threshold:85_000,upper:90_000},
    wolf:{metric:'score',condition:'gte',threshold:85_000,upper:90_000},
  },
};
const draft='  新候補 \n\n新候補  ';
const prediction = (locked=false):Prediction=>{
  const game=startGame('prediction',units,participants,defaults) as Prediction;
  return {...game,roulette:{...game.roulette,enabled:true,category:'カスタム',custom:['旧候補'],
    used:{カスタム:['既出候補']},drawn:locked ? {'1':'既出候補'} : {},drawnCategories:locked ? {'1':'カスタム'} : {}}};
};

function rawSave(page:Page) {
  return page.evaluate(()=>localStorage.getItem('utapa:v1'));
}

async function saved(page:Page):Promise<Store> {
  return JSON.parse((await rawSave(page))!);
}

async function seed(page:Page,game:Session) {
  const raw=JSON.stringify({...initial,players,game,revision:'final-qa'});
  await page.goto('/');
  await page.evaluate(value=>localStorage.setItem('utapa:v1',value),raw);
  await page.reload();
  return raw;
}

async function holdLock(page:Page) {
  await page.goto('/');
  await page.evaluate(()=>new Promise<void>(ready=>{
    void navigator.locks.request('utapa:v1',()=>new Promise<void>(release=>{
      document.addEventListener('qa-release',()=>release(),{once:true});
      ready();
    }));
  }));
  return ()=>page.evaluate(async()=>{
    document.dispatchEvent(new Event('qa-release'));
    await navigator.locks.request('utapa:v1',()=>{});
  });
}

async function showEditor(page:Page,settings=false) {
  await page.getByRole('button',{name:settings ? '設定' : '再開する',exact:true}).click();
  await page.getByText('カスタム候補を編集',{exact:true}).click();
  const input=page.getByRole('textbox',{name:'1行に1候補'});
  await expect(input).toBeVisible();
  return input;
}

test('UT-010 rejects a missing first-round vote before displaying gameplay and preserves recovery data',async ({page})=>{
  const raw=await seed(page,{...priorVote,ballots:[]});
  await expect(page.getByRole('heading',{name:'保存データを開けません'})).toBeVisible();
  await expect(page.getByRole('button',{name:'再開する'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'投票画面を開く'})).toHaveCount(0);
  await expect(page.getByText('投票結果',{exact:true})).toHaveCount(0);
  expect(await rawSave(page)).toBe(raw);
  expect((await saved(page)).players).toEqual(players);
  await page.getByRole('button',{name:'初期化',exact:true}).click();
  await page.getByRole('button',{name:'キャンセル'}).click();
  expect(await rawSave(page)).toBe(raw);
  expect(await page.evaluate(()=>localStorage.getItem('utapa:recovery'))).toBeNull();
  await page.getByRole('button',{name:'初期化',exact:true}).click();
  await page.getByRole('button',{name:'確定する'}).click();
  await expect(page.getByRole('heading',{name:'UTAPA!'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('utapa:recovery'))).toBe(raw);
  expect(await rawSave(page)).toBeNull();
});

test('UT-010 resumes a version 1 first ballot with exact-match missions and credits the recorded votes once',async ({page})=>{
  await seed(page,priorVote);
  await page.getByRole('button',{name:'再開する'}).click();
  expect(await saved(page)).toMatchObject({players,game:priorVote});
  for (const name of ['QA-B','QA-C']) {
    await expect(page.getByRole('heading',{name:`${name} さん`})).toBeVisible();
    await page.getByRole('button',{name:'投票画面を開く'}).click();
    await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'QA-A',exact:true}).click();
    await page.getByRole('button',{name:'投票を確定'}).click();
  }
  await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
  await expect(page.getByText('総合得点85点ちょうど',{exact:true})).toBeVisible();
  await page.getByText('投票の内訳',{exact:true}).click();
  await expect(page.locator('.vote-details li')).toHaveText(['QA-AQA-B','QA-BQA-A','QA-CQA-A']);
  const result=await saved(page);
  expect(result.game).toMatchObject({phase:'result',ballots:[[b,a,a]],executed:[a],credited:true});
  expect(result.players.map(player=>player.points)).toEqual([13,6,6]);
  await page.reload();
  await page.getByRole('button',{name:'再開する'}).click();
  await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
  expect(await saved(page)).toEqual(result);
});

for (const reloadWhileWaiting of [true,false]) {
  const timing=reloadWhileWaiting ? 'before' : 'after';
  test(`UT-015 resumes the last committed candidates on reload ${timing} releasing the write lock`,async ({page,context})=>{
    const game=prediction();
    const raw=await seed(page,game);
    const input=await showEditor(page);
    const other=await context.newPage();
    const release=await holdLock(other);
    await input.fill(draft);
    const save=page.getByRole('button',{name:'候補を保存'});
    await save.click();
    await expect.soft(input).toHaveValue(draft);
    await expect.soft(page.getByText('保存中…',{exact:true})).toBeVisible({timeout:2500});
    await expect.soft(save).toBeDisabled();
    await expect.soft(page.getByRole('button',{name:'抽選する'})).toBeDisabled();
    expect(await rawSave(page)).toBe(raw);
    if (reloadWhileWaiting) {
      await page.reload();
      await expect(await showEditor(page)).toHaveValue('旧候補');
      await release();
      expect(await rawSave(page)).toBe(raw);
    } else {
      await release();
      await expect(input).toHaveValue('新候補');
      await expect(page.getByText('保存中…',{exact:true})).toHaveCount(0);
      expect(await saved(page)).toMatchObject({players,game:{...game,roulette:{...game.roulette,custom:['新候補']}}});
      await page.reload();
      await expect(await showEditor(page)).toHaveValue('新候補');
      await page.getByRole('button',{name:'抽選する'}).click();
      await expect(page.locator('.draw')).toHaveText('新候補');
    }
  });
}

test('UT-015 saves from settings only when the lock is released and preserves the draw and history',async ({page,context})=>{
  const game=prediction(true);
  const raw=await seed(page,game);
  const input=await showEditor(page,true);
  const release=await holdLock(await context.newPage());
  await input.fill(draft);
  const save=page.getByRole('button',{name:'候補を保存'});
  await save.click();
  await expect(page.getByText('保存中…',{exact:true})).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(input).toBeDisabled();
  await expect(input).toHaveValue(draft);
  await expect(page.locator('.draw')).toHaveText('既出候補');
  expect(await rawSave(page)).toBe(raw);
  await release();
  await expect(input).toHaveValue('新候補');
  await expect(page.getByText('保存中…',{exact:true})).toHaveCount(0);
  expect(await saved(page)).toMatchObject({players,game:{...game,roulette:{...game.roulette,custom:['新候補']}}});
  await page.reload();
  await expect(await showEditor(page,true)).toHaveValue('新候補');
  await expect(page.locator('.draw')).toHaveText('既出候補');
});

test('UT-015 preserves candidates and points when the settings write fails',async ({page})=>{
  const raw=await seed(page,prediction(true));
  const input=await showEditor(page,true);
  await page.evaluate(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if (this===localStorage && key==='utapa:v1') throw new DOMException('QA full storage','QuotaExceededError');
      set.call(this,key,value);
    };
  });
  await input.fill(draft);
  await page.getByRole('button',{name:'候補を保存'}).click();
  await expect(page.getByRole('heading',{name:'端末への保存に失敗しました'})).toBeVisible();
  await expect(page.getByText('保存中…',{exact:true})).toHaveCount(0);
  await expect(input).toHaveCount(0);
  expect(await rawSave(page)).toBe(raw);
  await page.reload();
  await expect(await showEditor(page,true)).toHaveValue('旧候補');
  expect((await saved(page)).players).toEqual(players);
});

test('UT-015 cannot overwrite a newer save from another tab',async ({page,context})=>{
  await seed(page,prediction(true));
  const input=await showEditor(page,true);
  const other=await context.newPage();
  const release=await holdLock(other);
  await input.fill(draft);
  await page.getByRole('button',{name:'候補を保存'}).click();
  await expect(page.getByText('保存中…',{exact:true})).toBeVisible();
  const latest=await other.evaluate(()=>{
    const data:Store=JSON.parse(localStorage.getItem('utapa:v1')!);
    data.revision='qa-other-tab';
    data.players[0].points=16;
    if (data.game?.kind==='prediction') data.game.roulette.custom=['別タブの候補'];
    const raw=JSON.stringify(data);
    localStorage.setItem('utapa:v1',raw);
    return raw;
  });
  await expect(page.getByText(/別のタブで更新/)).toBeVisible();
  await expect(page.getByText('保存中…',{exact:true})).toHaveCount(0);
  await release();
  expect(await rawSave(page)).toBe(latest);
  await expect(await showEditor(page,true)).toHaveValue('別タブの候補');
  await expect(page.locator('.draw')).toHaveText('既出候補');
  expect((await saved(page)).players.map(player=>player.points)).toEqual([16,0,0]);
});

test('UT-015 saves and restores custom candidates without a network connection',async ({page,context})=>{
  await seed(page,prediction(true));
  const input=await showEditor(page,true);
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible({timeout:15_000});
  await context.setOffline(true);
  await input.fill(draft);
  await page.getByRole('button',{name:'候補を保存'}).click();
  await expect(input).toHaveValue('新候補');
  await page.reload();
  await expect(await showEditor(page)).toHaveValue('新候補');
  await expect(page.locator('.draw')).toHaveText('既出候補');
  expect((await saved(page)).players).toEqual(players);
});
