import { expect, test, type Page } from '@playwright/test';
import { defaults, initial, type Store, type Wolf } from '../lib/model';
import { group, startGame } from '../lib/rules';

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
  await page.getByRole('button',{name:'結果を見る'}).evaluate(button=>{
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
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
  const guess=page.getByRole('textbox',{name:'予想スコア'});
  await guess.fill('79.91');
  await expect(guess).toHaveAccessibleDescription('小数第1位まで入力できます。');
  await guess.fill('70.0');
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
  await page.getByRole('checkbox',{name:'ポイントを加算する'}).check();
  await resume(page);
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.locator('.board li').filter({hasText:'アキ'})).toContainText('-3 pt');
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
    await cache.delete('/');
  });
  await page.getByRole('button',{name:'ホーム',exact:true}).click();
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await page.getByRole('button',{name:'オフライン用ファイルを再取得'}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible();
  await page.evaluate(async ()=>{
    const version=new URL(navigator.serviceWorker.controller!.scriptURL).searchParams.get('v');
    const cache=await caches.open('utapa-shell-'+version);
    const chunk=(await cache.keys()).find(request=>new URL(request.url).pathname.startsWith('/_next/static/'));
    if (!chunk || !await cache.delete(chunk)) throw new Error('Expected a cached chunk');
    window.dispatchEvent(new PageTransitionEvent('pageshow'));
  });
  await page.getByRole('button',{name:'オフライン用ファイルを再取得'}).click();
  await expect(page.getByText('オフラインで遊べます。')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.locator('.board')).toContainText('アキ');
  const freshTab=await context.newPage();
  await freshTab.goto('/');
  await freshTab.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(freshTab.locator('.board')).toContainText('アキ');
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

function readSave(page:Page):Promise<Store> {
  return page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!));
}

async function mobileLayout(page:Page, width:number) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test('invalid timer drafts are retained for editing but never persisted with the timer off',async ({page})=>{
  await page.goto('/');
  await page.getByRole('heading',{name:'UTAPA!'}).waitFor();
  const players=[{id:'a',name:'アキ',points:10},{id:'b',name:'フユ',points:0},{id:'c',name:'ナツ',points:0}];
  await page.evaluate(value=>localStorage.setItem('utapa:v1',JSON.stringify(value)),{...initial,players});

  await openGame(page,'カラオケ人狼');
  const minutes=page.getByRole('textbox',{name:'議論時間（分）'});
  const next=page.getByRole('button',{name:'参加者を選ぶ'});
  for (const invalid of ['0','61','1.5','']) {
    await minutes.fill(invalid);
    await expect(next).toBeDisabled();
  }
  for (const valid of ['1','60']) {
    await minutes.fill(valid);
    await expect(next).toBeEnabled();
  }
  await minutes.fill('61');
  const timer=page.getByRole('checkbox',{name:'議論タイマー'});
  await timer.uncheck();
  await timer.check();
  await expect(minutes).toHaveValue('61');
  await expect(next).toBeDisabled();
  await timer.uncheck();
  await roster(page,[]);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await secret(page,'アキ','役職カードを開く');
  await page.getByRole('button',{name:/確認完了/}).click();
  await expect(page.getByRole('heading',{name:'フユ さん'})).toBeVisible();
  expect((await readSave(page)).game?.config.timerMinutes).toBe(3);
  await resume(page);
  for (const name of ['フユ','ナツ']) {
    await secret(page,name,'役職カードを開く');
    await page.getByRole('button',{name:/確認完了/}).click();
  }
  const scoop=page.getByRole('textbox',{name:'しゃくり回数'});
  await scoop.fill('-1');
  await expect(scoop).toHaveAccessibleDescription(/回数は0以上/);
  for (const [name,value] of [['総合得点','85'],['しゃくり回数','１０'],['こぶし回数','5'],['ビブラート回数','5']]) {
    await page.getByRole('textbox',{name}).fill(value);
  }
  await expect(scoop).toHaveValue('10');
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await expect(page.getByText('タイマーOFF')).toBeVisible();
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await expect(page.locator('.board li').filter({hasText:'アキ'})).toContainText('10 pt');
});

test('a malformed legacy timer preserves the whole game and is saved only on the next successful write',async ({page})=>{
  const players=[{id:'a',name:'アキ',points:10},{id:'b',name:'フユ',points:0},{id:'c',name:'ナツ',points:0}];
  const wolf=startGame('wolf',group(players,0),players.map(p=>p.id),{...defaults,timer:false,timerMinutes:61}) as Wolf;
  const raw={...initial,revision:'legacy',players,game:{...wolf,cursor:1}};
  await page.goto('/');
  await page.getByRole('heading',{name:'UTAPA!'}).waitFor();
  await page.evaluate(value=>localStorage.setItem('utapa:v1',JSON.stringify(value)),raw);
  await resume(page);
  expect(await readSave(page)).toEqual(raw);
  await secret(page,'フユ','役職カードを開く');
  await page.evaluate(()=>{
    Storage.prototype.setItem=()=>{throw new DOMException('Test write failure','QuotaExceededError');};
  });
  await page.getByRole('button',{name:/確認完了/}).click();
  await expect(page.getByRole('heading',{name:'端末への保存に失敗しました'})).toBeVisible();
  expect(await readSave(page)).toEqual(raw);
  await resume(page);
  await secret(page,'フユ','役職カードを開く');
  await page.getByRole('button',{name:/確認完了/}).click();
  await expect(page.getByRole('heading',{name:'ナツ さん'})).toBeVisible();
  const recovered=await readSave(page);
  expect(recovered.players).toEqual(players);
  expect(recovered.game).toEqual({...raw.game,cursor:2,config:{...raw.game.config,timerMinutes:3}});
});

for (const width of [320,390]) {
  test(`duplicate names, secret ballots and results remain distinguishable at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:844});
    await openGame(page,'カラオケ人狼');
    await mobileLayout(page,width);
    for (const metric of ['しゃくり回数','こぶし回数','ビブラート回数']) {
      await page.getByRole('checkbox',{name:metric}).uncheck();
    }
    await roster(page,['QA-A',' QA-A ','ナツ'.repeat(15)]);
    const names=['QA-A（1）','QA-A（2）','ナツ'.repeat(15)];
    await mobileLayout(page,width);
    await expect(page.getByRole('button',{name:names[0],exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:names[1],exact:true})).toBeVisible();
    await page.getByRole('button',{name:'ゲーム開始'}).click();
    for (const name of names) {
      await secret(page,name,'役職カードを開く');
      await mobileLayout(page,width);
      await page.getByRole('button',{name:/確認完了/}).click();
    }
    await expect(page.getByRole('heading',{name:'リレー歌唱'})).toBeVisible();
    await mobileLayout(page,width);
    await page.getByRole('textbox',{name:'総合得点'}).fill('85');
    await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
    await page.getByRole('button',{name:'秘密投票へ'}).click();
    for (const round of [0,1]) {
      const title=round ? '決選投票' : '秘密投票';
      const choose=round ? '処刑候補を選ぶ' : '投票先を選ぶ';
      for (const index of [0,1,2]) {
        const handoff=page.getByRole('heading',{level:2,name:`${names[index]} さん`});
        await expect(handoff).toBeFocused();
        await expect(page.getByRole('heading',{level:1})).toHaveText(title);
        await expect(page.locator('.choices button')).toHaveCount(0);
        await page.getByRole('button',{name:'投票画面を開く'}).click();
        await expect(page.getByRole('heading',{level:2,name:choose})).toBeFocused();
        await expect(page.getByRole('heading',{level:1})).toHaveCount(1);
        if (!index && !round) {
          await page.getByRole('button',{name:'画面を隠す'}).click();
          await expect(handoff).toBeFocused();
          await page.getByRole('button',{name:'投票画面を開く'}).click();
        }
        await expect(page.getByRole('button',{name:names[index],exact:true})).toHaveCount(0);
        await page.getByRole('button',{name:names[(index+1)%names.length],exact:true}).click();
        await page.getByRole('button',{name:'投票を確定'}).click();
        if (!index) {
          await expect(page.locator('.choices button')).toHaveCount(0);
          await resume(page);
          await expect(page.getByRole('heading',{name:`${names[1]} さん`,level:2})).toBeFocused();
          await expect(page.locator('.choices button, [aria-pressed=true]')).toHaveCount(0);
        }
      }
    }
    await expect(page.getByRole('heading',{level:1})).toHaveText('市民が人狼を見破った！');
    await mobileLayout(page,width);
    const saved=await readSave(page);
    const game=saved.game as Wolf;
    expect(game.ballots[0]).toEqual([saved.players[1].id,saved.players[2].id,saved.players[0].id]);
    expect(saved.players[0].name).toBe('QA-A');
    expect(saved.players[1].name).toBe('QA-A');
    await page.getByRole('button',{name:'ポイント',exact:true}).click();
    for (const index of [0,1]) {
      await expect(page.locator('.board li').filter({hasText:names[index]})).toContainText(`${saved.players[index].points} pt`);
    }
  });
}

test('home icons confirm the end of a session from play, settings and points',async ({page})=>{
  await openGame(page,'採点ブラックジャック');
  await roster(page,['アキ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await page.getByRole('textbox',{name:'採点スコア'}).fill('87');
  await page.getByRole('button',{name:'採点を入力'}).click();
  await page.getByRole('button',{name:'採点を確定し、秘密選択へ'}).click();
  await secret(page,'アキ','選択画面を開く');
  await page.getByRole('button',{name:'STAND · 止まる'}).click();
  await page.getByRole('button',{name:'結果を見る'}).click();
  await expect(page.getByRole('heading',{name:'アキ の勝利！'})).toBeVisible();
  const id=(await readSave(page)).game!.id;
  await page.reload();
  await page.getByRole('button',{name:/採点予想/}).click();
  await page.getByRole('dialog',{name:'新しいゲームを始めますか？'}).getByRole('button',{name:'キャンセル'}).click();
  await page.getByRole('button',{name:'再開する'}).click();

  for (const [screen,home,title] of [
    [null,'ホーム','アキ の勝利！'],['設定','ウタパ！ ホーム','設定'],['ポイント','ホーム','総合ポイント'],
  ] as const) {
    if (screen) await page.getByRole('button',{name:screen,exact:true}).click();
    const controls=home==='ホーム' ? page.getByRole('navigation') : page;
    await controls.getByRole('button',{name:home,exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'ゲームを終了しますか？'});
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button',{name:'キャンセル'}).click();
    await expect(page.getByRole('heading',{name:title,level:1})).toBeVisible();
    expect((await readSave(page)).game?.id).toBe(id);
    if (screen) await page.getByRole('button',{name:'ゲームに戻る'}).click();
  }
  await page.getByRole('button',{name:'ポイント',exact:true}).click();
  await page.getByRole('checkbox',{name:'ポイントを加算する'}).uncheck();
  await page.getByRole('button',{name:'ウタパ！ ホーム',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'確定する'}).click();
  await expect(page.getByRole('heading',{name:'UTAPA!'})).toBeVisible();
  expect(await readSave(page)).toMatchObject({game:null,points:false,players:[{name:'アキ',points:10}]});
});

test('custom roulette rejects 101 distinct entries and persists exactly the normalized 100',async ({page})=>{
  await openGame(page,'採点ブラックジャック');
  await roster(page,['アキ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  await page.getByRole('checkbox',{name:'選曲ルーレット'}).check();
  await page.getByLabel('カテゴリ').selectOption('カスタム');
  await page.getByText('カスタム候補を編集',{exact:true}).click();
  const input=page.getByRole('textbox',{name:'1行に1候補'});
  const save=page.getByRole('button',{name:'候補を保存'});
  const normalized=Array.from({length:100},(_,index)=>`候補 ${index+1}`).join('\n');
  await input.fill(`${normalized}\n候補 101`);
  await expect(input).toHaveAccessibleDescription(/101 \/ 最大 100 件.*減らしてください/);
  await expect(save).toBeDisabled();
  await input.fill(`  ${normalized}\n\n 候補 1 `);
  await expect(input).toHaveAccessibleDescription(/有効な候補 100 \/ 最大 100 件 入力文字数 \d+ \/ 最大 10000/);
  await save.click();
  await expect(input).toHaveValue(normalized);
  await page.getByRole('button',{name:'抽選する'}).click();
  const picked=await page.locator('.draw').innerText();
  await resume(page);
  await expect(page.locator('.draw')).toHaveText(picked);
  await expect(page.getByRole('button',{name:'抽選する'})).toHaveCount(0);
  await page.getByText('カスタム候補を編集',{exact:true}).click();
  await expect(input).toHaveValue(normalized);
});

test('score entry tells format, precision and range apart and accepts Japanese numeric input',async ({page})=>{
  await openGame(page,'採点ブラックジャック');
  await roster(page,['アキ']);
  await page.getByRole('button',{name:'ゲーム開始'}).click();
  const score=page.getByRole('textbox',{name:'採点スコア'});
  await expect(score).not.toHaveAttribute('aria-invalid');
  for (const [value,message] of [
    ['100.001','得点は0〜100点で入力してください。'],
    ['90.1234','小数第3位まで入力できます。'],
    ['abc','得点は数字で入力してください（例 87.3）。'],
  ]) {
    await score.fill(value);
    await expect(score).toHaveAttribute('aria-invalid','true');
    await expect(score).toHaveAccessibleDescription(message);
    await expect(page.getByRole('button',{name:'採点を入力'})).toBeDisabled();
  }
  await score.fill('８７．３５２');
  await expect(score).toHaveValue('87.352');
  await expect(score).not.toHaveAttribute('aria-invalid');
  await page.getByRole('button',{name:'採点を入力'}).click();
  await expect(page.locator('.board .numeric')).toHaveText('7');
});
