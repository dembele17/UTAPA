import { createServer } from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { encode, initial, defaults } from '../lib/model';
import { group, startGame } from '../lib/rules';

const previousFixture = 'qa-previous';
const fixtureScript = '/_next/static/qa-previous.js';

// Switch what the same browser origin serves, including requests made from the worker.
async function releaseServer(baseURL:string) {
  const state={previous:false,failStage:false};
  const server=createServer(async (request,response)=>{
    const path=request.url ?? '/';
    try {
      if (state.failStage && path==='/stage.webp') {
        response.writeHead(503).end('QA unavailable');
        return;
      }
      const oldBuild=state.previous && process.env.UTAPA_QA_PREVIOUS_URL;
      if (state.previous && !oldBuild) {
        if (path==='/') {
          response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
            `<!doctype html><meta name="utapa-build" content="${previousFixture}"><script src="${fixtureScript}" defer></script><h1>旧ビルド</h1>`,
          );
          return;
        }
        if (path===fixtureScript) {
          response.writeHead(200,{'Content-Type':'text/javascript'}).end(
            `if (!navigator.serviceWorker.controller) void navigator.serviceWorker.register('/sw.js?v=${previousFixture}');`,
          );
          return;
        }
      }
      const upstream=await fetch(new URL(path,oldBuild || baseURL),{headers:{'Accept-Encoding':'identity'}});
      const headers=Object.fromEntries(upstream.headers);
      delete headers['content-encoding'];
      delete headers['content-length'];
      response.writeHead(upstream.status,headers).end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      response.writeHead(502).end('QA origin unavailable');
    }
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if (!address || typeof address==='string') throw new Error('QA server has no port');
  return {
    state,url:`http://127.0.0.1:${address.port}`,
    close:()=>new Promise<void>(resolve=>{
      server.close(()=>resolve());
      server.closeAllConnections();
    }),
  };
}

function controllerVersion(page:Page) {
  return page.evaluate(()=>{
    const controller=navigator.serviceWorker.controller;
    return controller ? new URL(controller.scriptURL).searchParams.get('v') : null;
  });
}

test('first precache failure offers retry without reloading or touching the save',async ({page,context,baseURL})=>{
  const origin=await releaseServer(baseURL!);
  try {
    origin.state.failStage=true;
    await page.goto(origin.url);
    await page.getByRole('button',{name:'ポイント',exact:true}).click();
    await page.getByRole('textbox',{name:'プレイヤー名'}).fill('QA-A');
    await page.getByRole('button',{name:'追加',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>localStorage.getItem('utapa:v1'))).toContain('QA-A');
    const previous=await page.evaluate(()=>localStorage.getItem('utapa:v1'));
    await page.getByRole('button',{name:'設定',exact:true}).click();
    const retry=page.getByRole('button',{name:'オフライン用ファイルを再取得'});
    await expect(retry).toBeVisible({timeout:20_000});
    expect(await controllerVersion(page)).toBeNull();
    origin.state.failStage=false;
    await retry.click();
    await expect(page.getByRole('heading',{name:'設定'})).toBeVisible();
    await expect(page.getByText('オフラインで遊べます。')).toBeVisible();
    expect(await page.evaluate(()=>localStorage.getItem('utapa:v1'))).toBe(previous);
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button',{name:'ポイント',exact:true}).click();
    await expect(page.locator('.board')).toContainText('QA-A');
  } finally {
    await origin.close();
  }
});

test('an older worker reports the offline fallback until the new build activates',async ({page,context,baseURL})=>{
  const origin=await releaseServer(baseURL!);
  try {
    origin.state.previous=true;
    await page.goto(origin.url);
    await expect.poll(()=>controllerVersion(page)).toBeTruthy();
    const previous=await controllerVersion(page);
    const roster=[{id:'qa-a',name:'QA-A',points:10}];
    const game=startGame('blackjack',group(roster,0),['qa-a'],defaults);
    const raw=encode({...initial,revision:'qa',players:roster,game});
    await page.evaluate(value=>localStorage.setItem('utapa:v1',value),raw);

    origin.state.previous=false;
    const next=await context.newPage();
    await next.goto(origin.url);
    const current=await next.locator('meta[name="utapa-build"]').getAttribute('content');
    expect(current).not.toBe(previous);
    await next.getByRole('button',{name:'設定',exact:true}).click();
    await expect(next.getByText(/更新待ちです。現在オフラインで開くと、以前のバージョン/)).toBeVisible();
    await expect.poll(()=>next.evaluate(async ()=>{
      const worker=(await navigator.serviceWorker.getRegistration())?.waiting;
      return worker ? new URL(worker.scriptURL).searchParams.get('v') : null;
    })).toBe(current);
    const incoming = context.serviceWorkers().find(worker=>new URL(worker.url()).searchParams.get('v')===current);
    expect(incoming).toBeDefined();

    await context.setOffline(true);
    await next.reload();
    await expect(next.locator('meta[name="utapa-build"]')).toHaveAttribute('content',previous!);
    expect(await next.evaluate(()=>localStorage.getItem('utapa:v1'))).toBe(raw);
    await context.setOffline(false);
    await next.close();
    await page.close();

    // A new in-scope navigation can become a client of the old worker while it is still releasing.
    await expect.poll(()=>incoming!.evaluate(()=>{
      const {registration}=globalThis as unknown as {registration:ServiceWorkerRegistration};
      return registration.active ? {
        version:new URL(registration.active.scriptURL).searchParams.get('v'),
        state:registration.active.state,
      } : null;
    })).toEqual({version:current,state:'activated'});
    const updated=await context.newPage();
    await updated.goto(origin.url,{waitUntil:'domcontentloaded'});
    await updated.getByRole('button',{name:'設定',exact:true}).click();
    await expect(updated.getByText('オフラインで遊べます。')).toBeVisible({timeout:15_000});
    expect(await controllerVersion(updated)).toBe(current);
    expect(await updated.evaluate(()=>localStorage.getItem('utapa:v1'))).toBe(raw);
    await updated.getByRole('button',{name:'ゲームに戻る'}).click();
    await expect(updated.getByRole('heading',{name:'歌唱と採点'})).toBeVisible();
    await updated.getByRole('button',{name:'ポイント',exact:true}).click();
    await expect(updated.locator('.board')).toContainText('10 pt');
  } finally {
    await origin.close();
  }
});
