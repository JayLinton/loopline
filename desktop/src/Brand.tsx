import {useState} from "react";
export function Brand({interactive=false}:{interactive?:boolean}){
 const [cycle, replay]=useState(0)
 const mark=<svg key={cycle} className={"brandInk"+(cycle||!interactive?" draw":"")} viewBox="0 0 100 100" aria-hidden="true">
   <path d="M10 73C30 62 64 29 64 17C64 5 45 12 34 31C11 72 39 99 69 71C87 54 88 32 73 46C49 69 49 117 93 62" pathLength={100} fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round"/>
 </svg>
 return interactive?<button aria-label="Loopline" className="brandReplay" onClick={()=>replay(cycle+1)}>{mark}</button>:mark
}
