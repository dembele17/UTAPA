import { expect, test, type Page } from '@playwright/test';

async function openGame(page:Page, name:string) {
  await page.goto('/');
  await page.getByRole('button',{name:new RegExp(name)}).click();
  await page.getByRole('button',{name:'スキップ'}).click();
}

async function roster(page:Page,names:string[]) {
  await page.getByRole('button',{name:'参加者を選ぶ'}).click();
  for (const name of names) {
    await page.getByRole('textbox',{name:'参加者名'}).fill(name);
    await page.getByRole('button',{name:'追加',exact:true}).click();
  }
}

async function resume(page:Page) {
  await page.reload();
  await page.getByRole('button',{name:'再開する'}).click();
}

async function secret(page:Page,name:string,open:string) {
  await expect(page.getByRole('heading',{name:`${name} さん`})).toBeVisible();
  await page.getByRole('button',{name:open}).click();
}

test('blackjack resolves a tie, locks the roulette, and persists a single award',async ({page})=>{
  await openGame(page,'採点ブラックジャック');
  await roster(page,['アキ','フユ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).check();
  await page.getByRole('button',{name:'抽選する'}).click();
  const draw=await page.locator('.draw').innerText();
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).uncheck();
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).check();
  await page.getByLabel('カテゴリ').selectOption('テーマ');
  await expect(page.locator('.draw')).toHaveText(draw);
  await resume(page);
  await expect(page.locator('.draw')).toHaveText(draw);
  await page.getByRole('textbox',{name:'採点スコア'}).fill('100.001');
  await expect(page.getByRole('button',{name:'採点を入力'})).toBeDisabled();
  for (const raw of ['87.352','88']) {
    await page.getByRole('textbox',{name:'採点スコア'}).fill(raw);
    await page.getByRole('button',{name:'採点を入力'}).click();
  }
  await page.getByText('採点を修正',{exact:true}).click();
  await page.getByRole('textbox',{name:'フユ'}).fill('97');
  await page.getByRole('button',{name:'採点を確定し、秘密選択へ'}).click();
  for (const name of ['アキ','フユ']) {
    await secret(page,name,'選択画面を開く');
    await page.getByRole('button',{name:'STAND · 止まる'}).click();
    await expect(page.getByText('攻める？ 止まる？')).toHaveCount(0);
  }
  await page.getByRole('button',{name:'結果を見る'}).click();
  await expect(page.getByRole('heading',{name:'アキ・フユ の勝利！'})).toBeVisible();
  await resume(page);
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.locator('.board li')).toHaveCount(2);
  await expect(page.getByText('10 pt',{exact:true})).toHaveCount(2);
  await page.getByRole('button',{name:'ゲームに戻る'}).click();
  await page.getByRole('button',{name:'再戦'}).click();
  await expect(page.getByRole('heading',{name:'歌唱と採点'})).toBeVisible();
  await expect(page.getByText('アキ',{exact:true})).toBeVisible();
});

test('prediction hides earlier predictions, applies loss, and uses the live points preference',async ({page})=>{
  await openGame(page,'採点予想');
  await roster(page,['アキ','フユ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await page.getByRole('button',{name:'参加する',exact:true}).click();
  await secret(page,'アキ','予想画面を開く');
  await page.getByRole('textbox',{name:'予想スコア'}).fill('70.0');
  await page.getByRole('button',{name:'予想を確定'}).click();
  await resume(page);
  await secret(page,'フユ','予想画面を開く');
  await expect(page.getByRole('textbox',{name:'予想スコア'})).toHaveValue('');
  await page.getByRole('textbox',{name:'予想スコア'}).fill('88.9');
  await page.getByRole('button',{name:'予想を確定'}).click();
  await page.getByRole('textbox',{name:'採点スコア'}).fill('88.901');
  await page.getByRole('button',{name:'採点を確定し、予想を公開'}).click();
  await expect(page.getByRole('heading',{name:'フユ の勝利！'})).toBeVisible();
  await expect(page.getByText('-3 pt',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'次の歌唱者'}).click();
  await expect(page.getByRole('heading',{name:'フユ'})).toBeVisible();
  await page.getByRole('button',{name:'参加しない'}).click();
  await secret(page,'アキ','予想画面を開く');
  await page.getByRole('textbox',{name:'予想スコア'}).fill('80');
  await page.getByRole('button',{name:'予想を確定'}).click();
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await page.getByRole('checkbox',{name:'ポイントを加算する'}).uncheck();
  await page.getByRole('button',{name:'ゲームに戻る'}).click();
  await page.getByRole('textbox',{name:'採点スコア'}).fill('80.000');
  await page.getByRole('button',{name:'採点を確定し、予想を公開'}).click();
  await expect(page.getByText('ポイントOFFで確定した結果です。')).toBeVisible();
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.getByText('-3 pt',{exact:true})).toBeVisible();
});

test('wolf restores the next secret and real-time timer, then resolves a runoff offline',async ({page,context})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await openGame(page,'カラオケ人狼');
  await roster(page,['アキ','フユ','ナツ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await secret(page,'アキ','役職カードを開く');
  await expect(page.getByRole('heading',{name:/あなたは/})).toBeVisible();
  await page.getByRole('button',{name:/確認完了/}).click();
  await expect(page.getByRole('heading',{name:/あなたは/})).toHaveCount(0);
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible({timeout:10000});
  await context.setOffline(true);
  await resume(page);
  for (const name of ['フユ','ナツ']) {
    await secret(page,name,'役職カードを開く');
    await page.getByRole('button',{name:/確認完了/}).click();
  }
  for (const [label,score] of [['総合得点','85.000'],['しゃくり回数','10'],['こぶし回数','5'],['ビブラート回数','5']]) {
    await page.getByRole('textbox',{name:label}).fill(score);
  }
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await page.getByRole('button',{name:'−1 分'}).click();
  await page.getByRole('button',{name:'−1 分'}).click();
  await page.getByRole('button',{name:'−1 分'}).click();
  await expect(page.getByText(/時間です/)).toBeVisible();
  await page.getByRole('button',{name:'＋1 分'}).click();
  await resume(page);
  await expect(page.getByLabel('残り時間')).toHaveText(/^(1:00|0:5\d)$/);
  await expect(page.getByText('陣営ミッション',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'秘密投票へ'}).click();
  for (const round of [0,1]) {
    if (round) await expect(page.getByRole('heading',{name:'決選投票'})).toBeVisible();
    for (const [player,candidate] of [['アキ','フユ'],['フユ','ナツ'],['ナツ','アキ']]) {
      await secret(page,player,'投票画面を開く');
      await expect(page.getByRole('button',{name:player,exact:true})).toHaveCount(0);
      await page.getByRole('button',{name:candidate,exact:true}).click();
      await page.getByRole('button',{name:'投票を確定'}).click();
    }
  }
  await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
  await expect(page.getByText(/処刑 · /)).toHaveText(/処刑 · フユ、ナツ、アキ/);
  expect(errors).toEqual([]);
});

test('setup rejects empty teams, and mobile home has no horizontal overflow',async ({page})=>{
  await openGame(page,'採点予想');
  await page.getByLabel('対戦形式').selectOption('true');
  await roster(page,['アキ','フユ']);
  await page.getByRole('button',{name:'チームを編成'}).click();
  const first=page.locator('.team').first();
  const second=page.locator('.team').last();
  await first.locator('.chips button').click();
  await second.getByRole('button',{name:'このチームへ移動'}).click();
  await expect(page.getByRole('button',{name:'ゲーム開始'})).toBeDisabled();
  await expect(page.getByText(/空のチームに/)).toBeVisible();
  await page.getByRole('button',{name:'均等にランダム編成'}).click();
  await expect(page.getByRole('button',{name:'ゲーム開始'})).toBeEnabled();
  await page.getByRole('button',{name:'ウタパ！ ホーム'}).click();
  for (const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('a partial cache can be repaired and cache repair preserves registered names',async ({page,context})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await page.getByRole('textbox',{name:'プレイヤー名'}).fill('アキ');
  await page.getByRole('button',{name:'追加',exact:true}).click();
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible({timeout:10000});
  await page.evaluate(async ()=>{
    const version=new URL(navigator.serviceWorker.controller!.scriptURL).searchParams.get('v');
    const cache=await caches.open('utapa-shell-'+version);
    await cache.delete('/stage.webp');
  });
  await page.reload();
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await page.getByRole('button',{name:'オフライン用ファイルを再取得'}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.locator('.board')).toContainText('アキ');
});

test('broken saves must be confirmed and are kept for recovery',async ({page})=>{
  await page.goto('/');
  await page.getByRole('heading',{name:'UTAPA!'}).waitFor();
  await page.evaluate(()=>localStorage.setItem('utapa:v1','invalid'));
  await page.reload();
  await expect(page.getByRole('heading',{name:'保存データを開けません'})).toBeVisible();
  await page.getByRole('button',{name:'初期化',exact:true}).click();
  await page.getByRole('button',{name:'キャンセル',exact:true}).click();
  expect(await page.evaluate(()=>localStorage.getItem('utapa:v1'))).toBe('invalid');
  await page.getByRole('button',{name:'初期化',exact:true}).click();
  await page.getByRole('button',{name:'確定する',exact:true}).click();
  await expect(page.getByRole('heading',{name:'UTAPA!'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('utapa:recovery'))).toBe('invalid');
});

test('two tabs cannot credit the same prediction twice',async ({page,context})=>{
  await openGame(page,'採点予想');
  await roster(page,['アキ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await page.getByRole('button',{name:'参加する',exact:true}).click();
  await secret(page,'アキ','予想画面を開く');
  await page.getByRole('textbox',{name:'予想スコア'}).fill('87.3');
  await page.getByRole('button',{name:'予想を確定'}).click();
  await page.getByRole('textbox',{name:'採点スコア'}).fill('87.352');
  const other=await context.newPage();
  await other.goto('/');
  await other.getByRole('button',{name:'再開する'}).click();
  await expect(other.getByRole('textbox',{name:'採点スコア'})).toHaveValue('87.352');
  const confirm={name:'採点を確定し、予想を公開'};
  // Dispatch both clicks against the rendered buttons as close together as possible.
  const sent=await Promise.allSettled([page,other].map(tab=>tab.getByRole('button',confirm).dispatchEvent('click',{},{timeout:1500})));
  expect(sent.some(result=>result.status==='fulfilled')).toBe(true);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!).players[0].points)).toBe(3);
  await other.reload();
  await other.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(other.locator('.board')).toContainText('3 pt');
  await expect(other.locator('.board')).not.toContainText('6 pt');
});
