'use client';

import { useEffect, useRef, useState } from 'react';

type OfflineStatus = 'loading' | 'ready' | 'unavailable' | 'update-ready' | 'update-missing' | 'unsupported';
const build = process.env.NEXT_PUBLIC_CACHE_VERSION;
const timeoutMs = 15_000;

function versionOf(worker: ServiceWorker | null | undefined) {
  return worker ? new URL(worker.scriptURL).searchParams.get('v') : null;
}

async function offlineReady(version: string) {
  const options = {cacheName:'utapa-shell-'+version};
  const marker = await caches.match('/__utapa_ready__',options);
  const assets: unknown = marker ? await marker.json() : null;
  if (!Array.isArray(assets) || !assets.includes('/') || !assets.every(asset=>typeof asset==='string')) return false;
  return (await Promise.all(assets.map(asset=>caches.match(asset,options)))).every(response=>response?.ok);
}

function repairCache(worker: ServiceWorker) {
  return new Promise<void>((resolve,reject)=>{
    const channel = new MessageChannel();
    const timeout = window.setTimeout(()=>finish(false),timeoutMs);
    function finish(ok:boolean) {
      clearTimeout(timeout);
      channel.port1.close();
      if (ok) resolve();
      else reject(new Error('Offline cache could not be repaired'));
    }
    channel.port1.onmessage = event=>finish(event.data===true);
    try {
      worker.postMessage('repair',[channel.port2]);
    } catch {
      channel.port2.close();
      finish(false);
    }
  });
}

export function useOffline(settingsOpen: boolean) {
  const [status,setStatus] = useState<OfflineStatus>('loading');
  const [repairing,setRepairing] = useState(false);
  const actions = useRef<{refresh:()=>Promise<void>; repair:()=>Promise<void>}>(null);

  useEffect(()=>{
    if (process.env.NODE_ENV!=='production' || !build || !('serviceWorker' in navigator) || !('caches' in window)) {
      const frame = requestAnimationFrame(()=>setStatus('unsupported'));
      return ()=>cancelAnimationFrame(frame);
    }

    const serviceWorkers = navigator.serviceWorker;
    let mounted = true;
    let preparing = false;
    let timer: number | undefined;
    let inspection = 0;
    let installer: ServiceWorker | null = null;
    let registration: ServiceWorkerRegistration | undefined;

    async function refresh() {
      const check = ++inspection;
      const version = versionOf(serviceWorkers.controller);
      const waiting = versionOf(registration?.waiting);
      const updating = !!version && (version!==build || (waiting!==null && waiting!==version));
      let next: OfflineStatus = preparing ? 'loading' : 'unavailable';
      if (version) {
        const ready = await offlineReady(version).catch(()=>false);
        next = updating ? (ready ? 'update-ready' : 'update-missing') : (ready ? 'ready' : 'unavailable');
      }
      if (mounted && check===inspection) setStatus(next);
    }

    function stopPreparing() {
      clearTimeout(timer);
      preparing = false;
    }

    function workerChanged() {
      if (installer?.state==='redundant') stopPreparing();
      void refresh();
    }

    function watchInstaller() {
      installer?.removeEventListener('statechange',workerChanged);
      installer = registration?.installing ?? registration?.waiting ?? null;
      installer?.addEventListener('statechange',workerChanged);
      workerChanged();
    }

    function watchRegistration(value:ServiceWorkerRegistration | undefined) {
      registration?.removeEventListener('updatefound',watchInstaller);
      registration = value;
      registration?.addEventListener('updatefound',watchInstaller);
      watchInstaller();
    }

    async function install() {
      clearTimeout(timer);
      preparing = true;
      timer = window.setTimeout(()=>{
        stopPreparing();
        void refresh();
      },timeoutMs);
      try {
        const current = await serviceWorkers.getRegistration();
        if (!mounted) return;
        watchRegistration(current);
        // A page restored from the old cache already has a worker. Leave any newer waiting worker in place.
        if (![current?.active,current?.installing,current?.waiting].some(worker=>versionOf(worker)===build)) {
          const registered = await serviceWorkers.register('/sw.js?v='+build);
          if (mounted) watchRegistration(registered);
        }
      } catch {
        stopPreparing();
      }
      if (serviceWorkers.controller) stopPreparing();
      await refresh();
    }

    async function repair() {
      setRepairing(true);
      try {
        const controller = serviceWorkers.controller;
        if (controller && versionOf(controller)===build) await repairCache(controller);
        else await install();
      } catch {
        // Recheck the existing cache even when the network request fails.
      } finally {
        if (mounted) {
          await refresh();
          setRepairing(false);
        }
      }
    }

    function controllerChanged() {
      stopPreparing();
      void refresh();
    }
    function inspect() { void refresh(); }
    function onVisible() { if (!document.hidden) inspect(); }

    actions.current = {refresh,repair};
    serviceWorkers.addEventListener('controllerchange',controllerChanged);
    window.addEventListener('pageshow',inspect);
    document.addEventListener('visibilitychange',onVisible);
    void install();
    return ()=>{
      mounted = false;
      stopPreparing();
      actions.current = null;
      registration?.removeEventListener('updatefound',watchInstaller);
      installer?.removeEventListener('statechange',workerChanged);
      serviceWorkers.removeEventListener('controllerchange',controllerChanged);
      window.removeEventListener('pageshow',inspect);
      document.removeEventListener('visibilitychange',onVisible);
    };
  },[]);

  useEffect(()=>{
    if (settingsOpen) void actions.current?.refresh();
  },[settingsOpen]);

  return {status,repairing,repair:()=>void actions.current?.repair()};
}
