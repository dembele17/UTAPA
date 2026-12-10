import { expect, test, type Page } from '@playwright/test';
import { categories, categoryNames } from '../lib/catalog';
import { defaults, initial, type Blackjack, type Prediction, type Session } from '../lib/model';
import { group, startGame } from '../lib/rules';

const players=['アキ','フユ','ナツ','ミキ'].map((name,index)=>({id:`p${index}`,name,points:index===0 ? 10 : 0}));
async function seed(page:Page,game:Session|Record<string,unknown>) {
  await page.goto('/');
  await page.evaluate(value=>localStorage.setItem('utapa:v1',JSON.stringify(value)),{...initial,revision:'roulette-qa',players,game});
  await page.reload();
}
async function resume(page:Page) {
  await page.getByRole('button',{name:'再開する'}).click();
}

test('a team blackjack title hint stays attached to the result across changes and reload',async ({page})=>{
  await page.setViewportSize({width:320,height:720});
  const prompt='「ふ」から始まる曲';
  await page.addInitScript(value=>{Math.random=()=>value;},(categories.タイトル.indexOf(prompt)+0.5)/49);
  const game=startGame('blackjack',group(players,2,()=>0),players.map(p=>p.id),{...defaults,team:true}) as Blackjack;
  await seed(page,{...game,roulette:{...game.roulette,category:'タイトル',enabled:true,mode:'round'}});
  await resume(page);
  await page.getByRole('button',{name:'抽選する'}).click();
  const hint=page.getByText('※「ぶ」「ぷ」から始まる曲もOK！',{exact:true});
  await expect(page.locator('.draw')).toHaveText(prompt);
  await expect(hint).toBeVisible();
  const category=page.getByRole('combobox',{name:'カテゴリ',exact:true});
  await expect(category.locator('option')).toHaveText(categoryNames);
  await category.selectOption('カスタム');
  await expect(hint).toBeVisible();
  const toggle=page.getByRole('checkbox',{name:'選曲ルーレット'});
  await toggle.uncheck();
  await toggle.check();
  await page.reload();
  await resume(page);
  await expect(hint).toBeVisible();
  await expect(page.getByRole('button',{name:'抽選する'})).toHaveCount(0);
  await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
  await page.getByRole('button',{name:'採点を入力'}).click();
  await expect(page.getByRole('heading',{name:'チーム 2'})).toBeVisible();
  await expect(hint).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button',{name:'ルールを見る'}).click();
  await expect(page.getByRole('dialog').getByText(/頭文字は曲名の読み方で判定/)).toBeVisible();
});

for (const [width,retired,drawn] of [[390,'思い出',true],[430,'チャレンジ',false]] as const) {
  test(`legacy ${retired} resumes at ${width}px without offering that category`,async ({page})=>{
    await page.setViewportSize({width,height:720});
    await page.addInitScript(()=>{Math.random=()=>0;});
    const game=startGame('prediction',group(players.slice(0,1),0),[players[0].id],defaults) as Prediction;
    await seed(page,{...game,round:5,roulette:{...game.roulette,enabled:true,category:retired,custom:['保存済み'],
      drawn:drawn ? {'5':'学生時代'} : {},used:{'カスタム':['保存済み']}}});
    await resume(page);
    await expect(page.getByText('第 5 曲',{exact:true})).toBeVisible();
    const category=page.getByRole('combobox',{name:'カテゴリ',exact:true});
    await expect(category).toHaveValue('年代');
    await expect(category.locator('option')).toHaveText(categoryNames);
    if (drawn) {
      await expect(page.locator('.draw')).toHaveText('学生時代');
      await expect(page.getByRole('button',{name:'抽選する'})).toHaveCount(0);
      await category.selectOption('ジャンル');
      await page.getByRole('button',{name:'参加しない'}).click();
      await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
      await page.getByRole('button',{name:'採点を確定し、予想を公開'}).click();
      await page.getByRole('button',{name:'次の歌唱者'}).click();
    } else await category.selectOption('ジャンル');
    await page.getByRole('button',{name:'抽選する'}).click();
    await expect(page.locator('.draw')).toHaveText('J-POP');
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!))).toMatchObject({
      players,game:{id:game.id,participants:game.participants,units:game.units,roulette:{custom:['保存済み'],used:{'カスタム':['保存済み']}}},
    });
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('each built-in category can draw offline and custom kana text has no built-in hint',async ({page,context})=>{
  await page.addInitScript(()=>{Math.random=()=>0;});
  const game=startGame('prediction',group(players.slice(0,1),0),[players[0].id],defaults) as Prediction;
  await seed(page,{...game,roulette:{...game.roulette,enabled:true,custom:['「は」から始まる曲']}});
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible({timeout:15000});
  await context.setOffline(true);
  await page.reload();
  await resume(page);
  for (const [index,category] of categoryNames.entries()) {
    if (index>0) {
      await page.getByRole('button',{name:'参加しない'}).click();
      await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
      await page.getByRole('button',{name:'採点を確定し、予想を公開'}).click();
      await page.getByRole('button',{name:'次の歌唱者'}).click();
    }
    await page.getByRole('combobox',{name:'カテゴリ',exact:true}).selectOption(category);
    await page.getByRole('button',{name:'抽選する'}).click();
    await expect(page.locator('.draw')).toHaveText(category==='カスタム' ? '「は」から始まる曲' : categories[category][0]);
    await expect(page.getByText(/から始まる曲もOK/)).toHaveCount(0);
  }
  await page.reload();
  await resume(page);
  await expect(page.locator('.draw')).toHaveText('「は」から始まる曲');
});
