import { useEffect, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { ChevronDown, ChevronUp, Lightbulb, RotateCcw } from 'lucide-react';

type Suggestion = {from:Square;to:Square;san:string;promotion:string|null};
export type Hint = Suggestion & {fen:string};
export type Review = {move:string;grade:string;label:string;rating:number;loss_cp:number;message:string;suggestion:Suggestion|null;depth:number};
export default function Coach({beforeFen,move,onSuggestion,hint,onClearHint,onReview}:{beforeFen?:string;move?:string;onSuggestion:(hint:Hint)=>void;hint:Hint|null;onClearHint:()=>void;onReview:(key:string,review:Review)=>void}){
 const [collapsed,setCollapsed]=useState(false);
 const [attempt,setAttempt]=useState(0);
 const [state,setState]=useState<{key:string;review?:Review;error?:string}>({key:''});
 const cache=useRef(new Map<string,Review>());
 const key=beforeFen&&move?beforeFen+'|'+move:'';
 useEffect(()=>{
  if(!beforeFen||!move)return;
  const cached=cache.current.get(key);
  if(cached){setState({key,review:cached});return;}
  const controller=new AbortController();let active=true;
  setState({key});
  const g=new Chess(beforeFen);const played=g.move(move);
  fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fen:beforeFen,move:played.from+played.to+(played.promotion||'')}),signal:controller.signal})
   .then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.detail||'教练暂时无法分析');return data as Review;})
   .then(review=>{if(active){if(cache.current.size>=100)cache.current.clear();cache.current.set(key,review);setState({key,review});}})
   .catch(e=>{if(active&&e.name!=='AbortError')setState({key,error:e.message});});
  return()=>{active=false;controller.abort();};
 },[key,beforeFen,move,attempt]);
 const current=state.key===key?state:undefined;
 const review=current?.review;
 useEffect(()=>{if(review)onReview(key,review);},[key,review,onReview]);
 return <aside className={'coach '+(collapsed?'coach-collapsed':'')} aria-label="国际象棋教练">
  <div className="coach-identity"><svg viewBox="0 0 80 80" className="coach-avatar" aria-label="教练头像" role="img"><circle cx="40" cy="40" r="39" fill="#b5cd8d"/><path d="M9 80Q10 57 40 56Q69 57 72 80" fill="#344f42"/><path d="M32 52h16v13l-8 9-8-9" fill="#e2ac85"/><ellipse cx="40" cy="33" rx="21" ry="25" fill="#edc39d"/><path d="M19 32Q12 4 38 6Q65 1 62 32L55 23Q44 28 30 18L24 33" fill="#e9e9dc"/><path d="M24 43Q29 62 40 62Q54 59 57 43L47 48L40 46L33 48Z" fill="#f5f2e7"/><path d="M36 47Q40 42 45 47" fill="none" stroke="#b67a5e" strokeWidth="2"/><g fill="none" stroke="#3b493d" strokeWidth="2.5"><rect x="22" y="30" width="15" height="12" rx="5"/><rect x="43" y="30" width="15" height="12" rx="5"/><path d="M37 34h6"/></g><g fill="#343d33"><circle cx="30" cy="35" r="1.7"/><circle cx="50" cy="35" r="1.7"/></g></svg><div><strong>你的棋局教练</strong><span>STOCKFISH · 每一步，一起思考</span></div><button onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?'展开教练提示':'收起教练提示'} aria-expanded={!collapsed}>{collapsed?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</button></div>
  {!collapsed&&<div className="coach-bubble" aria-live="polite" aria-atomic="true">{hint?<><div className="coach-verdict"><Lightbulb size={17}/><strong>试试更好的走法</strong></div><p>已回到走棋前的局面。将棋子从 <b>{hint.from}</b> 走到 <b>{hint.to}</b>（{hint.san}），棋盘上的金色箭头为你指路。</p><button className="coach-secondary" onClick={onClearHint}>收起建议</button></>:!key?<><div className="coach-verdict"><Lightbulb size={17}/><strong>准备好你的第一步了吗？</strong></div><p>每走一步，我都会为你评价。如果出现失误，我们一起找到更好的落点。</p></>:current?.error?<><p>{current.error}</p><button className="coach-secondary" onClick={()=>setAttempt(a=>a+1)}>重新分析</button></>:!review?<><div className="coach-thinking"><i/><i/><i/></div><p>正在分析 {move}，比较这一步与最佳着法…</p></>:<><div className={'coach-verdict '+review.grade}><strong>{review.label}</strong><span>{review.move} · {review.rating} 分</span></div><p>{review.message}</p>{review.suggestion&&beforeFen&&<button className="coach-suggestion" onClick={()=>onSuggestion({...review.suggestion!,fen:beforeFen})}><RotateCcw size={15}/>回到上一步查看 {review.suggestion.san}<span>{review.suggestion.from} → {review.suggestion.to}</span></button>}<small>Stockfish 深度 {review.depth} · 引擎估算</small></>}</div>}
 </aside>;
}
