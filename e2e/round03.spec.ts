import { expect, test, type Page } from '@playwright/test';
import { defaults, initial, type Prediction, type Session, type Store, type Wolf } from '../lib/model';
import { group, startGame } from '../lib/rules';

const players=['アキ','フユ','ナツ'].map((name,index)=>({id:`qa-${index}`,name,points:index===0 ? 10 : 0}));
const participants=players.map(player=>player.id);
const units=group(players,0);

function singing(timer=true) {
  return {...startGame('wolf',units,participants,{...defaults,timer,timerMinutes:1}) as Wolf,
    phase:'sing' as const,values:{score:'85',scoop:'10',kobushi:'5',vibrato:'5'}};
}
async function seed(page:Page,game:Session) {
  await page.goto('/');
  await page.evaluate(data=>localStorage.setItem('utapa:v1',JSON.stringify(data)),{...initial,revision:'qa',players,game});
  await page.reload();
}
function saved(page:Page):Promise<Store> {
  return page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!));
}
async function resume(page:Page) {
  await page.getByRole('button',{name:'再開する'}).click();
}
async function lock(page:Page) {
  await page.goto('/');
  await page.evaluate(()=>new Promise<void>(ready=>{
    void navigator.locks.request('utapa:v1',()=>new Promise<void>(release=>{
      document.addEventListener('qa-release',()=>release(),{once:true});
      ready();
    }));
  }));
  return ()=>page.evaluate(()=>{
    document.dispatchEvent(new Event('qa-release'));
    return Date.now();
  });
}

for (const width of [320,390,430]) {
  test(`discussion gets its full minute after storage lock release at ${width}px`,async ({page,context})=>{
    await page.setViewportSize({width,height:812});
    const game=singing();
    await seed(page,game);
    await resume(page);
    const other=await context.newPage();
    const release=await lock(other);
    const submit=page.getByRole('button',{name:'採点を確定し、議論へ'});
    await submit.click();
    await expect(page.getByRole('status')).toHaveText('保存中…');
    // The real five-second delay reproduces a lock wait that previously shortened the timer.
    await new Promise(resolve=>setTimeout(resolve,5100));
    await expect(page.getByRole('heading',{name:'リレー歌唱'})).toBeVisible();
    await expect(submit).toBeDisabled();
    expect((await saved(page)).game).toEqual(game);
    const releasedAt=await release();
    const timer=page.getByLabel('残り時間');
    await expect(timer).toHaveText(/^(1:00|0:59)$/);
    const session=(await saved(page)).game as Wolf;
    expect(session.phase).toBe('discussion');
    expect(session.deadline!-releasedAt).toBeGreaterThanOrEqual(59_900);
    expect(session.deadline!-releasedAt).toBeLessThan(61_000);
    await expect(timer).toHaveText(/^0:5[0-7]$/,{timeout:10_000});
    await page.reload();
    await resume(page);
    await expect(timer).toHaveText(/^0:[0-5]\d$/);
    expect((await saved(page)).game).toEqual(session);
  });
}

test('a failed or superseded discussion write preserves the last saved singing state',async ({page,context})=>{
  const game=singing();
  await seed(page,game);
  await resume(page);
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('QA write failure','QuotaExceededError');};});
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await expect(page.getByRole('heading',{name:'端末への保存に失敗しました'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'議論タイム'})).toHaveCount(0);
  expect((await saved(page)).game).toEqual(game);
  await page.reload();
  await resume(page);
  await expect(page.getByRole('textbox',{name:'総合得点'})).toHaveValue('85');

  const other=await context.newPage();
  const release=await lock(other);
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await expect(page.getByRole('status')).toHaveText('保存中…');
  await other.evaluate(()=>{
    const store=JSON.parse(localStorage.getItem('utapa:v1')!);
    localStorage.setItem('utapa:v1',JSON.stringify({...store,revision:'competing-write',
      game:{...store.game,values:{...store.game.values,score:'90'}}}));
  });
  await release();
  await expect(page.getByText(/別のタブで更新/)).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.getByRole('textbox',{name:'総合得点'})).toHaveValue('90');
  expect((await saved(page)).game).toEqual({...game,values:{...game.values,score:'90'}});
});

test('timer OFF is saved without a deadline',async ({page})=>{
  await seed(page,singing(false));
  await resume(page);
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await expect(page.getByText('タイマーOFF')).toBeVisible();
  expect((await saved(page)).game).toMatchObject({phase:'discussion',deadline:null});
});

for (const width of [320,390,430]) {
  test(`custom text stays editable across the 10000-unit boundary at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:812});
    const base=startGame('prediction',units,participants,defaults) as Prediction;
    await seed(page,{...base,roulette:{...base.roulette,category:'カスタム',enabled:true,custom:['元の候補'],drawn:{'1':'元の候補'}}});
    await resume(page);
    const editor=page.getByText('カスタム候補を編集',{exact:true});
    await editor.click();
    const input=page.getByRole('textbox',{name:'1行に1候補'});
    const save=page.getByRole('button',{name:'候補を保存'});
    const single='曲'.repeat(9999);
    await input.fill(single);
    await expect(input).toHaveAccessibleDescription(/9999 \/ 最大 10000/);
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(async()=>((await saved(page)).game as Prediction).roulette.custom).toEqual([single]);

    const boundary='🎶'.repeat(4998)+'🎼'+'\n末';
    expect(boundary.length).toBe(10000);
    await input.fill(boundary);
    await expect(input).toHaveAccessibleDescription(/10000 \/ 最大 10000/);
    await expect(save).toBeEnabled();
    await save.click();
    const list=boundary.split('\n');
    await expect.poll(async()=>((await saved(page)).game as Prediction).roulette.custom).toEqual(list);
    const oversized=boundary+'尾';
    await input.fill(oversized);
    await expect(input).toHaveValue(oversized);
    await expect(input).toHaveAccessibleDescription(/10001 \/ 最大 10000.*入力を短く/);
    await expect(input).toHaveAttribute('aria-invalid','true');
    await expect(save).toBeDisabled();
    await expect(page.locator('.draw')).toHaveText('元の候補');
    await input.fill(boundary);
    await expect(save).toBeEnabled();
    await input.fill(oversized);
    await page.reload();
    await resume(page);
    await expect(page.locator('.draw')).toHaveText('元の候補');
    await editor.click();
    await expect(input).toHaveValue(boundary);
    await expect(save).toBeEnabled();
  });
}

test('phone navigation labels fit on one line and all three destinations are operable',async ({page})=>{
  await page.goto('/');
  const nav=page.getByRole('navigation');
  for (const width of [320,390,420,421,430,440,460]) {
    await page.setViewportSize({width,height:812});
    for (const [name,title] of [['設定','設定'],['ポイント','総合ポイント'],['ホーム','UTAPA!']]) {
      const button=nav.getByRole('button',{name,exact:true});
      await expect(button.getByText(name,{exact:true})).toBeVisible();
      expect(await button.evaluate(el=>{
        const span=el.querySelector('span')!, icon=el.querySelector('svg')!;
        const range=document.createRange();
        range.selectNodeContents(span);
        const label=span.getBoundingClientRect(), box=el.getBoundingClientRect();
        return {lineCount:range.getClientRects().length,fullyVisible:label.left>=box.left && label.right<=box.right,
          large:box.width>=46 && box.height>=46,stacked:label.top>=icon.getBoundingClientRect().bottom};
      })).toMatchObject({lineCount:1,fullyVisible:true,large:true,...(width===320 ? {stacked:true} : {})});
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
      expect(await page.evaluate(()=>Math.max(document.querySelector('.topbar')!.scrollWidth,document.documentElement.scrollWidth))).toBeLessThanOrEqual(width);
    }
  }
});
