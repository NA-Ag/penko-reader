import React,{useEffect} from 'react';
import {LanguageCode,ReaderStatus,Translation} from '../../types';
import {useRsvpPlayer} from '../../hooks/useRsvpPlayer';
import OrpDisplay from '../OrpDisplay';
import Dialog from '../ui/Dialog';

interface Props {
  text:string;
  lang:LanguageCode;
  t:Translation;
  wpm:number;
  onClose:()=>void;
}

// Use a separate player to preserve the book position and any pasted Speed Reader text.
export default function PassagePlayer({text,lang,t,wpm,onClose}:Props) {
  const player=useRsvpPlayer({initialWpm:wpm,pauseOnPunctuation:true,chunkSize:1});
  const {load,pause}=player;
  useEffect(()=>{load(text,lang);},[load,text,lang]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden) pause();};
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[pause]);
  return <Dialog title={t.speedRead} isOpen size="md" closeLabel={t.close} onClose={onClose}>
    <div className="well h-32 flex items-center justify-center relative overflow-hidden">
      <OrpDisplay word={player.currentWord} fontSize={36} t={t} contentLanguage={lang}/>
    </div>
    <label className="flex items-center gap-3 text-sm">{t.speed}
      <input className="flex-1 min-w-0" type="range" min={100} max={1200} step={25} value={player.wpm} onChange={e=>player.setWpm(Number(e.target.value))}/>
      {player.wpm} wpm
    </label>
    <div className="flex gap-3 flex-wrap justify-center">
      <button className="btn btn-secondary" onClick={player.restart}>{t.restart}</button>
      <button className="btn btn-primary" onClick={player.toggle} disabled={!player.tokens.length}>
        {player.status===ReaderStatus.PLAYING?t.pausePractice:player.status===ReaderStatus.COMPLETED?t.readAgain:t.play}
      </button>
    </div>
  </Dialog>;
}
