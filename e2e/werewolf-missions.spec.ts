import { expect, test, type Page } from '@playwright/test';
import { defaults, initial, type Store, type Wolf } from '../lib/model';
import { group } from '../lib/rules';

const players = ['アキ','フユ','ナツ'].map((name,index)=>({id:`qa-${index}`,name,points:10+index}));
const participants = players.map(player=>player.id);
const units = group(players,0);
const legacy: Wolf = {
  id:'old-game',kind:'wolf',phase:'roles',cursor:1,round:1,credited:false,units,participants,
  config:{...defaults,metrics:['score','scoop'],timer:false},wolves:[participants[0]],values:{},deadline:null,
  missions:{
    wolf:{metric:'scoop',condition:'gte',threshold:10,upper:12},
    citizen:{metric:'score',condition:'eq',threshold:85_000,upper:90_000},
  },
  ballots:[],candidates:[],executed:[],
};
const modes = /対立型|独立型/;
const missionCard = (page:Page)=>page.locator('.mission strong');

function saved(page:Page): Promise<Store> {
  return page.evaluate(()=>JSON.parse(localStorage.getItem('utapa:v1')!));
}

async function resume(page:Page) {
  await page.reload();
  await page.getByRole('button',{name:'再開する'}).click();
}

async function fit(page:Page) {
  expect(await page.locator('main').evaluate(element=>({
    main:element.scrollWidth<=element.clientWidth,
    page:document.documentElement.scrollWidth<=innerWidth,
  }))).toEqual({main:true,page:true});
}

async function showRole(page:Page,name:string,faction:string,mission:string) {
  await expect(page.getByRole('heading',{name:`${name} さん`})).toBeVisible();
  await expect(missionCard(page)).toHaveCount(0);
  await page.getByRole('button',{name:'役職カードを開く'}).click();
  await expect(page.getByRole('heading',{name:`あなたは${faction}`})).toBeVisible();
  await expect(missionCard(page)).toHaveText(mission);
  await expect(page.getByText(modes)).toHaveCount(0);
  await fit(page);
}

async function confirmRole(page:Page) {
  await page.getByRole('button',{name:/確認完了/}).click();
  await expect(missionCard(page)).toHaveCount(0);
}

async function ballot(page:Page,player:string,candidate:string) {
  await expect(page.getByRole('heading',{name:`${player} さん`})).toBeVisible();
  await page.getByRole('button',{name:'投票画面を開く'}).click();
  await expect(page.getByText(/ミッション達成|未達成/)).toHaveCount(0);
  await page.getByRole('button',{name:candidate,exact:true}).click();
  await page.getByRole('button',{name:'投票を確定'}).click();
}

const phoneScenarios = [
  {
    width:320,difficulty:'HARD',disabled:['こぶし回数','ビブラート回数'],roll:0.27,wolf:1,
    missions:{citizen:'総合得点80点以上',wolf:'総合得点80点未満'},
    values:[['総合得点','80.000'],['しゃくり回数','12']],points:[6,0,6],outcomes:['達成','未達成'],
  },
  {
    width:390,difficulty:'HARD',disabled:['しゃくり回数','こぶし回数'],roll:0.85,wolf:0,
    missions:{citizen:'ビブラート3〜5回',wolf:'総合得点80〜85点'},
    values:[['総合得点','85.000'],['ビブラート回数','3']],points:[3,6,6],outcomes:['達成','達成'],
  },
  {
    width:430,difficulty:'NORMAL',disabled:['総合得点','しゃくり回数','こぶし回数'],roll:0.9,wolf:0,
    missions:{citizen:'ビブラート2〜8回',wolf:'ビブラート5回以下'},
    values:[['ビブラート回数','9']],points:[0,3,3],outcomes:['未達成','未達成'],
  },
];

for (const scenario of phoneScenarios) {
  test(`new missions remain secret through a complete werewolf game at ${scenario.width}px`,async ({page,context})=>{
    await page.setViewportSize({width:scenario.width,height:812});
    await page.goto('/');
    await page.evaluate(data=>localStorage.setItem('utapa:v1',JSON.stringify(data)),{...initial,players});
    await page.reload();
    await page.getByRole('button',{name:/カラオケ人狼/}).click();
    await page.getByRole('button',{name:'スキップ'}).click();
    const difficulty=page.getByLabel('ミッション難易度');
    await expect(difficulty).toHaveAccessibleDescription('対立型では難易度に関係なく共通の閾値を使います。');
    await difficulty.selectOption(scenario.difficulty);
    for (const label of scenario.disabled) await page.getByRole('checkbox',{name:label}).uncheck();
    await page.getByRole('checkbox',{name:'議論タイマー'}).uncheck();
    await fit(page);
    await page.getByRole('button',{name:'参加者を選ぶ'}).click();
    await page.evaluate(roll=>{Math.random=()=>roll;},scenario.roll);
    await page.getByRole('button',{name:'ゲーム開始'}).click();
    for (const [i,player] of players.entries()) {
      const wolf=i===scenario.wolf;
      await showRole(page,player.name,wolf ? '人狼' : '市民',scenario.missions[wolf ? 'wolf' : 'citizen']);
      await expect(page.getByText(scenario.missions[wolf ? 'citizen' : 'wolf'],{exact:true})).toHaveCount(0);
      await confirmRole(page);
      if (scenario.width===390 && i===0) {
        await page.getByRole('button',{name:'設定',exact:true}).click();
        await expect(page.getByText('オフラインで遊べます。')).toBeVisible({timeout:15_000});
        await context.setOffline(true);
        await resume(page);
      }
    }
    await expect(page.getByRole('textbox')).toHaveCount(scenario.values.length);
    for (const [label,value] of scenario.values) await page.getByRole('textbox',{name:label}).fill(value);
    await fit(page);
    await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
    await expect(page.getByText(scenario.missions.citizen,{exact:true})).toHaveCount(0);
    await expect(page.getByText(scenario.missions.wolf,{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'秘密投票へ'}).click();
    for (const [i,player] of players.entries()) {
      await ballot(page,player.name,players[i===scenario.wolf ? (i+1)%3 : scenario.wolf].name);
    }
    await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
    for (const [index,side] of ['citizen','wolf'].entries()) {
      const faction=side==='citizen' ? '市民' : '人狼';
      const outcome=scenario.outcomes[index]==='達成' ? 'ミッション達成' : '未達成';
      await expect(page.getByRole('heading',{name:`${faction} · ${outcome}`,exact:true})).toBeVisible();
      await expect(page.getByText(scenario.missions[side as 'citizen'|'wolf'],{exact:true})).toBeVisible();
    }
    await expect(page.getByText(modes)).toHaveCount(0);
    await fit(page);
    const totals=players.map((player,i)=>({...player,points:player.points+scenario.points[i]}));
    await expect.poll(async()=>(await saved(page)).players).toEqual(totals);
    await resume(page);
    await expect(page.getByRole('heading',{name:'市民が人狼を見破った！'})).toBeVisible();
    expect((await saved(page)).players).toEqual(totals);
  });
}

test('a version 1 game resumes with old missions and partial ballots, then generates fresh missions on replay',async ({page})=>{
  await page.goto('/');
  await page.evaluate(data=>localStorage.setItem('utapa:v1',JSON.stringify(data)),{...initial,players,game:legacy});
  await resume(page);
  expect(await saved(page)).toMatchObject({players,game:legacy});
  await showRole(page,'フユ','市民','総合得点85点ちょうど');
  await confirmRole(page);
  await showRole(page,'ナツ','市民','総合得点85点ちょうど');
  await confirmRole(page);
  await page.getByRole('textbox',{name:'総合得点'}).fill('85.000');
  await page.getByRole('textbox',{name:'しゃくり回数'}).fill('9');
  await page.getByRole('button',{name:'採点を確定し、議論へ'}).click();
  await expect(page.getByText('総合得点85点ちょうど',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'秘密投票へ'}).click();
  await ballot(page,'アキ','フユ');
  await ballot(page,'フユ','アキ');
  await expect.poll(async()=>(await saved(page)).game).toMatchObject({phase:'vote',cursor:2,
    missions:legacy.missions,wolves:legacy.wolves,ballots:[[participants[1],participants[0]]]});
  await resume(page);
  await ballot(page,'ナツ','アキ');
  await expect(page.getByRole('heading',{name:'市民 · ミッション達成',exact:true})).toBeVisible();
  await expect(page.getByText('総合得点85点ちょうど',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'人狼 · 未達成',exact:true})).toBeVisible();
  const totals=players.map((player,i)=>({...player,points:player.points+(i===0 ? 0 : 6)}));
  await expect.poll(async()=>(await saved(page)).players).toEqual(totals);
  await page.evaluate(()=>{Math.random=()=>0.27;});
  await page.getByRole('button',{name:'再戦'}).click();
  await showRole(page,'アキ','市民','総合得点80点以上');
  const replay=await saved(page);
  expect(replay).toMatchObject({players:totals,game:{phase:'roles',cursor:0,ballots:[],
    missions:{citizen:{condition:'gte',threshold:80_000},wolf:{condition:'lt',threshold:80_000}}}});
  expect(replay.game!.id).not.toBe(legacy.id);
});
