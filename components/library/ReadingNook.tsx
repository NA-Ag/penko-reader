import React from 'react';
import {PenkoMascot} from '../PenkoMascot';

/** Local vector artwork. The animated mascot uses its original sprite. */
export default function ReadingNook() {
  return <div className="nook" aria-hidden="true">
    <svg viewBox="0 0 480 304" fill="none">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#272440"/><stop offset=".48" stopColor="#925673"/><stop offset=".8" stopColor="#ffad61"/></linearGradient>
        <linearGradient id="shade" x2="0" y2="1"><stop stopColor="#ef8036"/><stop offset="1" stopColor="#ffcf79"/></linearGradient>
        <radialGradient id="lamplight"><stop stopColor="#ffc76a" stopOpacity=".65"/><stop offset="1" stopColor="#f57c24" stopOpacity="0"/></radialGradient>
        <clipPath id="arch"><path d="M137 267V139a131 131 0 1 1 262 0v128Z"/></clipPath>
        <path id="pine" d="M0 0l-8 24 4-1-10 20 6-2-11 25h38L8 41l6 2L4 23l4 1Z"/>
      </defs>
      <path d="M127 269V139a141 141 0 1 1 282 0v130" fill="#341f21" stroke="#986244" strokeWidth="3"/>
      <g clipPath="url(#arch)">
        <path fill="url(#sky)" d="M130 0h280v270H130z"/>
        <circle cx="310" cy="85" r="27" fill="#fff1bc"/>
        <circle cx="310" cy="85" r="48" fill="#ffefb6" opacity=".09"/>
        {Array.from({length:43},(_,i)=><circle key={i} cx={138+(i*163)%253} cy={11+(i*79)%104} r={i%4===0?1.5:.8} fill="#ffe5b7"/>)}
        <path fill="#87516a" d="M120 177L213 99l50 51 41-28 36 32 56-50 28 117H120Z"/>
        <path fill="#4d3a55" d="M120 129l32-7 88 66 85-44 31 2 67-39v112H120Z"/>
        <path fill="#292836" d="M115 158Q256 249 417 143v125H115Z"/>
        {[144,170,191,217,329,354,380,397].map((x,i)=><use key={x} href="#pine" transform={`translate(${x} ${107+(i*31)%63}) scale(${1.55-(i%3)*.26})`} fill="#252533"/>)}
        <path d="M268 0v247M120 132h297" stroke="#422932" strokeWidth="8"/>
      </g>
      <ellipse cx="254" cy="276" rx="221" ry="22" fill="#140e14" opacity=".36"/>
      <path d="M29 251h432l-16 26H51Z" fill="#66392c"/>
      <path d="M29 250h432v10H29Z" fill="#b26741"/>
      <path d="M122 119v116m-32 13q6-17 32-17t32 17z" fill="#7f462b" stroke="#c8834d" strokeWidth="7"/>
      <circle cx="123" cy="144" r="126" fill="url(#lamplight)"/>
      <path d="M88 67q33-10 68 0l26 66H63Z" fill="url(#shade)"/>
      <path d="M68 133h111" stroke="#fff0b0" strokeWidth="6" strokeLinecap="round"/>
      <path d="M156 135v28" stroke="#ffdb91" strokeWidth="2"/><circle cx="156" cy="165" r="4" fill="#ffe496"/>
      {['#30645e','#9a4936','#cc8236'].map((color,i)=><g key={color} transform={`translate(${330+i*7} ${231-i*20})`}>
        <rect width={104-i*7} height="19" rx="4" fill={color}/>
        <path d={`M18 4h${86-i*7}v11H18Z`} fill="#ffdb9f"/>
        <path d="M7 3v13m4-13v13" stroke="#efbf77"/>
      </g>)}
      <path d="M365 151h46v22q0 18-22 18t-24-18z" fill="#f0cf9c"/>
      <path d="M410 158q25-5 15 12-3 6-16 6" stroke="#f0cf9c" strokeWidth="6"/>
      <ellipse cx="388" cy="152" rx="21" ry="4" fill="#542f2a"/>
      <path d="M382 144c-13-18 17-14 1-32m15 29c-9-14 13-14 2-24" stroke="#fff7df" strokeOpacity=".58" strokeWidth="3" strokeLinecap="round"/>
    </svg>
    <div><PenkoMascot size={136} pose="idle"/></div>
  </div>;
}
