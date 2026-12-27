import {useEffect} from 'react';

const dayKey = () => 'penko-reading-' + new Date().toLocaleDateString('sv-SE');
export function todaySeconds() {
  try {return Number(localStorage.getItem(dayKey())) || 0;} catch {return 0;}
}

// Count visible reading time. Long unattended stretches and suspended tabs are excluded.
export function useReadingTime() {
  useEffect(()=>{
    let last=Date.now(), activity=last;
    const tick=()=>{
      const now=Date.now();
      const elapsed=Math.min(now-last,15000,activity+120000-last);
      if (!document.hidden && elapsed>0) {
        try {localStorage.setItem(dayKey(),String(todaySeconds()+elapsed/1000));} catch { /* optional counter */ }
      }
      last=now;
    };
    const active=()=>{tick();activity=Date.now();};
    const visibility=()=>{last=activity=Date.now();};
    const timer=window.setInterval(tick,10000);
    const events=['pointerdown','keydown','wheel','touchstart'];
    events.forEach(e=>window.addEventListener(e,active,{passive:true}));
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',tick);
    return ()=>{
      window.clearInterval(timer);
      events.forEach(e=>window.removeEventListener(e,active));
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',tick);
      tick();
    };
  },[]);
}
