import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Chess, type Square } from 'chess.js';
import ChessPiece from './ChessPiece';
import Coach, { type Hint, type Review } from './Coach';
import { Activity, Bot, BookOpen, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Copy, Download, FlipVertical2, FolderOpen, Layers, Menu, Plus, Save, Search, Settings2, Upload, X, Zap } from 'lucide-react';

const SAMPLE = '[Event "Opera Game"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Date "1858.??.??"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';

type Line = {score:number|null;mate:number|null;depth:number;moves:string[];bestmove:string|null};
type SavedGame = {id:number;title:string;pgn:string;created_at:string};
function parse(pgn:string) { const g=new Chess(); g.loadPgn(pgn); const moves=g.history(); const root=new Chess(g.header().FEN || undefined); const fens=[root.fen()]; moves.forEach(m=>{root.move(m);fens.push(root.fen());}); return {moves,fens,headers:g.header()}; }
const initial=parse(SAMPLE);
const evaluation=(l?:Line)=>!l?'—':l.mate!==null?`M${l.mate}`:((l.score||0)/100>=0?'+':'')+((l.score||0)/100).toFixed(2);
async function api(path:string,options?:RequestInit) {const r=await fetch('/api'+path,options); if(!r.ok){const e=await r.json().catch(()=>({})); throw Error(e.detail||'服务暂不可用，请检查后端连接');}return r.json();}
export default function App(){
 const [game,setGame]=useState(()=>({moves:[] as string[],fens:[new Chess().fen()],headers:{} as Record<string,string|null>})),[cursor,setCursor]=useState(0),[flipped,setFlipped]=useState(false),[selected,setSelected]=useState<Square|null>(null),[lines,setLines]=useState<Line[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[enabled,setEnabled]=useState(true),[depth,setDepth]=useState(16),[modal,setModal]=useState<'import'|'library'|null>(null),[input,setInput]=useState(''),[format,setFormat]=useState('pgn'),[saved,setSaved]=useState<SavedGame[]>([]),[notice,setNotice]=useState(''),[title,setTitle]=useState('新棋局'),[tab,setTab]=useState('moves'),[mobile,setMobile]=useState(false);
 const [botMode,setBotMode]=useState(false),[humanColor,setHumanColor]=useState<'w'|'b'>('w'),[botSkill,setBotSkill]=useState(5),[botSession,setBotSession]=useState(0),[botRetry,setBotRetry]=useState(0),[botError,setBotError]=useState(''),[botThinking,setBotThinking]=useState(false);
 const [hint,setHint]=useState<Hint|null>(null);
 const [moveReview,setMoveReview]=useState<{key:string;grade:string;label:string}|null>(null);
 const receiveReview=useCallback((key:string,review:Review)=>setMoveReview({key,grade:review.grade,label:review.label}),[]);
 const dragRef=useRef<{from:Square;pointerId:number;startX:number;startY:number;size:number;type:string;color:string;moved:boolean}|null>(null);
 const suppressClick=useRef(false);
 const [drag,setDrag]=useState<{from:Square;x:number;y:number;size:number;type:string;color:string;over:Square|null}|null>(null);
 const request=useRef(0); const fen=game.fens[cursor]; const board=new Chess(fen); const last=cursor?new Chess(game.fens[cursor-1]).move(game.moves[cursor-1]):null;
 const liveFen=game.fens[game.fens.length-1];
 const liveGame=new Chess(game.fens[0]);game.moves.forEach(m=>liveGame.move(m));
 const canPlay=!botMode||(cursor===game.moves.length&&board.turn()===humanColor&&!liveGame.isGameOver());
 useEffect(()=>{
  setBotError('');setBotThinking(false);
  if(!botMode||liveGame.isGameOver()||liveGame.turn()===humanColor)return;
  const controller=new AbortController();let active=true;
  const count=game.moves.length;
  setBotThinking(true);
  api('/bot/move',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fen:liveFen,skill:botSkill,moves:game.moves}),signal:controller.signal})
   .then(result=>{
    if(!active)return;
    if(!result.move){setNotice('对局结束：'+result.result);return;}
    const next=new Chess(liveFen);
    const m=next.move({from:result.move.slice(0,2),to:result.move.slice(2,4),promotion:result.move[4]||'q'});
    setGame(previous=>previous.fens[previous.fens.length-1]===liveFen?{...previous,moves:[...previous.moves,m.san],fens:[...previous.fens,next.fen()]}:previous);
    setCursor(current=>current===count?count+1:current);
    setSelected(null);setHint(null);
   }).catch(e=>{if(active&&e.name!=='AbortError')setBotError(e.message);})
   .finally(()=>{if(active)setBotThinking(false);});
  return()=>{active=false;controller.abort();};
 },[botMode,liveFen,humanColor,botSkill,botSession,botRetry]);
 function startBot(){
  setGame({moves:[],fens:[new Chess().fen()],headers:{White:humanColor==='w'?'你':'Stockfish 机器人',Black:humanColor==='b'?'你':'Stockfish 机器人'}});
  setCursor(0);setSelected(null);setHint(null);setTitle('与机器人对弈');setFlipped(humanColor==='b');setBotSession(n=>n+1);setBotMode(true);
 }
 useEffect(()=>{const id=++request.current;setLines([]);setError('');setBusy(false);if(!enabled)return;setBusy(true);const timer=setTimeout(()=>{api('/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fen,depth,multipv:3})}).then(r=>{if(id===request.current)setLines(r.lines);}).catch(e=>{if(id===request.current)setError(e.message);}).finally(()=>{if(id===request.current)setBusy(false);});},300);return()=>clearTimeout(timer);},[fen,depth,enabled]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(t);}},[notice]);
 function go(n:number){setHint(null);setCursor(Math.max(0,Math.min(game.moves.length,n)));setSelected(null);}
 useEffect(()=>{
  function navigateWithKeyboard(event:KeyboardEvent){
   if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||modal||dragRef.current)return;
   if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
   const target=event.target;
   if(target instanceof HTMLElement&&(target.isContentEditable||target.closest('input,textarea,select,[role="textbox"],[role="slider"],[role="combobox"]')))return;
   event.preventDefault();
   setHint(null);setSelected(null);
   setCursor(current=>Math.max(0,Math.min(game.moves.length,current+(event.key==='ArrowLeft'?-1:1))));
  }
  window.addEventListener('keydown',navigateWithKeyboard);
  return()=>window.removeEventListener('keydown',navigateWithKeyboard);
 },[modal,game.moves.length]);

 function movePiece(from:Square,to:Square){
  if(!canPlay)return false;
  try{
   const g=new Chess(fen);
   const m=g.move({from,to,promotion:'q'});
   setGame({...game,moves:[...game.moves.slice(0,cursor),m.san],fens:[...game.fens.slice(0,cursor+1),g.fen()]});
   setCursor(cursor+1);setSelected(null);setHint(null);return true;
  }catch{return false;}
 }
 function click(s:Square){
  if(suppressClick.current){suppressClick.current=false;return;}
  if(selected&&movePiece(selected,s))return;
  setSelected(canPlay&&board.get(s)?.color===board.turn()?s:null);
 }
 function squareAt(x:number,y:number):Square|null{
  const square=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-square]');
  return square?.dataset.square as Square||null;
 }
 function startDrag(e:ReactPointerEvent<HTMLButtonElement>,from:Square){
  suppressClick.current=false;
  const piece=board.get(from);
  if(!canPlay||!e.isPrimary||e.button!==0||!piece||piece.color!==board.turn())return;
  dragRef.current={from,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,size:e.currentTarget.getBoundingClientRect().width,type:piece.type,color:piece.color,moved:false};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function updateDrag(e:ReactPointerEvent<HTMLButtonElement>){
  const current=dragRef.current;
  if(!current||current.pointerId!==e.pointerId)return;
  if(!current.moved&&Math.hypot(e.clientX-current.startX,e.clientY-current.startY)<5)return;
  current.moved=true;
  setSelected(current.from);
  setDrag({from:current.from,x:e.clientX,y:e.clientY,size:current.size,type:current.type,color:current.color,over:squareAt(e.clientX,e.clientY)});
 }
 function finishDrag(e:ReactPointerEvent<HTMLButtonElement>){
  const current=dragRef.current;
  if(!current||current.pointerId!==e.pointerId)return;
  dragRef.current=null;setDrag(null);
  if(current.moved){
   suppressClick.current=true;
   const to=squareAt(e.clientX,e.clientY);
   if(!to||!movePiece(current.from,to))setSelected(null);
  }
 }
 function cancelDrag(){
  if(dragRef.current?.moved){suppressClick.current=true;setSelected(null);}
  dragRef.current=null;setDrag(null);
 }
 useEffect(()=>{cancelDrag();},[fen,flipped,modal]);
 function pgn(){const g=new Chess(game.fens[0]);Object.entries(game.headers).forEach(([k,v])=>{if(v && !['FEN','SetUp','Result'].includes(k))g.header(k,v);});game.moves.forEach(m=>g.move(m));return g.pgn();}
 function load(text:string,isFen=false){setBotMode(false);setHint(null);try{if(isFen){const g=new Chess(text.trim());setGame({moves:[],fens:[g.fen()],headers:{}});setTitle('自定义局面');setCursor(0);}else{const next=parse(text);setGame(next);setTitle(next.headers.Event||'导入的棋局');setCursor(next.moves.length);}setSelected(null);setModal(null);setNotice('棋局已载入');}catch{setNotice('无法导入，请检查 '+(isFen?'FEN':'PGN')+' 格式');}}
 async function library(){setModal('library');try{setSaved(await api('/games'));}catch(e){setNotice((e as Error).message);}}
 async function save(){try{await api('/games',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,pgn:pgn()})});setNotice('棋局已保存到 MySQL');}catch(e){setNotice((e as Error).message);}}
 function download(){const url=URL.createObjectURL(new Blob([pgn()],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='knightlab-game.pgn';a.click();URL.revokeObjectURL(url);}
 const squares=Array.from({length:64},(_,i)=>`${'abcdefgh'[flipped?7-i%8:i%8]}${flipped?Math.floor(i/8)+1:8-Math.floor(i/8)}` as Square);
 const checkmate=board.isCheckmate();
 const winner=board.turn()==='w'?'黑方':'白方';
 const targets=selected?board.moves({square:selected,verbose:true}).map(m=>m.to):[];
 const activeHint=hint?.fen===fen?hint:null;
 const reviewKey=cursor?game.fens[cursor-1]+'|'+game.moves[cursor-1]:'';
 const quality=moveReview?.key===reviewKey?moveReview:null;
 const qualityMarks:Record<string,string>={best:'★',good:'✓',inaccuracy:'?!',mistake:'?',blunder:'??'};
 const point=(s:Square)=>({x:(flipped?7-('abcdefgh'.indexOf(s[0])):'abcdefgh'.indexOf(s[0]))*100+50,y:(flipped?Number(s[1])-1:8-Number(s[1]))*100+50});
 const start=activeHint?point(activeHint.from):null,end=activeHint?point(activeHint.to):null;
 const score=lines[0]?.mate!==null&&lines[0]?.mate!==undefined?(lines[0].mate>0?100:-100):(lines[0]?.score||0)/100;
 return <div className="app board-focused"><aside className={'sidebar '+(mobile?'open':'')}><a className="brand" href="/" aria-label="Knightlab 首页"><span className="brand-knight">♞</span>knightlab<span className="brand-dot">.</span></a><div className="workspace-label">你的棋局工作室</div><nav><button className="nav-item active" onClick={()=>setMobile(false)}><Activity size={21}/>棋局分析<span className="nav-pill">PRO</span></button><button className="nav-item" onClick={library}><FolderOpen size={21}/>我的棋局</button><button className="nav-item" onClick={()=>{setInput('');setModal('import');}}><Upload size={21}/>导入棋局</button><button className="nav-item" onClick={()=>{setBotMode(false);setGame(initial);setCursor(16);setTitle('歌剧院之局');setNotice('已载入 Morphy 经典棋局');}}><BookOpen size={21}/>经典棋局</button></nav><div className="side-bottom"><div className="engine-badge"><div className="engine-symbol"><Zap size={20}/></div><div><strong>Stockfish 引擎</strong><small>让每一步，更进一步</small></div></div><div className="profile"><div className="avatar">K</div><div><strong>本地工作空间</strong><small>专注你的下一步</small></div><span className="online-dot"/></div></div></aside>
 <main><header><div className="breadcrumb"><button className="icon mobile-menu" onClick={()=>setMobile(!mobile)} aria-label="切换导航"><Menu/></button>工作空间 <span>/</span><strong>棋局分析</strong></div><div className="header-right"><span className="local-label">LOCAL WORKSPACE</span><div className="small-avatar">K</div></div></header>
 <section className="page-heading"><div><div className="eyebrow">A BETTER MOVE STARTS HERE</div><h1>每一步，都值得深思<span>.</span></h1><p>探索变化，理解局面。与 Stockfish 一起发现棋局的更多可能。</p></div><button className="button light" onClick={()=>{setInput('');setModal('import');}}><Plus size={18}/>导入棋局</button></section>
 <div className="analysis-layout"><section className="board-column"><div className="board-caption"><div><span className="live-dot"/>自由分析 <span className="subtle">/ {title}</span></div><button className="icon" title="翻转棋盘" onClick={()=>setFlipped(!flipped)}><FlipVertical2 size={17}/></button></div><div className="player"><div className="player-avatar dark">♚</div><div><strong>{game.headers.Black||'黑方'}</strong><small>{game.headers.Black?'经典对局 · 1858':'执黑方'}</small></div><span className="side-tag">黑方</span></div>
 <div className="board-wrap"><div className="eval-bar" title="白方视角的引擎评分"><div className="eval-fill" style={{height:`${50+Math.max(-45,Math.min(45,score*9))}%`}}/><span>{evaluation(lines[0])}</span></div><div className="board" role="group" aria-label="国际象棋棋盘">{squares.map((s,i)=>{const piece=board.get(s);const light=(s.charCodeAt(0)-97+Number(s[1]))%2===0;return <button key={s} data-square={s} onPointerDown={e=>startDrag(e,s)} onPointerMove={updateDrag} onPointerUp={finishDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag} onDragStart={e=>e.preventDefault()} onClick={()=>click(s)} className={`square ${light?'light-square':'dark-square'} ${selected===s?'selected':''} ${activeHint?.from===s?'coach-from':''} ${activeHint?.to===s?'coach-to':''} ${canPlay&&piece?.color===board.turn()?'draggable-piece':''} ${drag?.from===s?'drag-source':''} ${drag?.over===s&&targets.includes(s)?'drag-destination':''} ${last&&(last.from===s||last.to===s)?'last-move':''} ${last?.to===s&&quality?'move-quality quality-'+quality.grade:''} ${checkmate&&piece?.type==='k'&&piece.color===board.turn()?'checkmated-king':''}`} title={checkmate&&piece?.type==='k'&&piece.color===board.turn()?'将死 #':last?.to===s&&quality?quality.label:undefined} aria-description={checkmate&&piece?.type==='k'&&piece.color===board.turn()?'将死':last?.to===s&&quality?quality.label:undefined} aria-label={`${s}${piece?' '+piece.color+piece.type:''}`}>{piece&&<ChessPiece type={piece.type} color={piece.color}/>}{checkmate&&piece?.type==='k'&&piece.color===board.turn()&&<span className="checkmate-symbol" aria-label="将死符号">#</span>}{last?.to===s&&quality&&<span className="quality-badge" aria-hidden="true">{qualityMarks[quality.grade]}</span>}{i%8===0&&<span className="rank">{s[1]}</span>}{i>=56&&<span className="file">{s[0]}</span>}{targets.includes(s)&&<span className={piece?'target capture':'target'}/>}</button>;})}{start&&end&&<svg className="suggestion-arrow" viewBox="0 0 800 800" aria-label={`建议从 ${activeHint!.from} 走到 ${activeHint!.to}`}><defs><marker id="coach-arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#f6d16e"/></marker></defs><line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#f6d16e" strokeWidth="14" strokeLinecap="round" opacity=".9" markerEnd="url(#coach-arrowhead)"/></svg>}</div></div>
 <div className="player"><div className="player-avatar white">♔</div><div><strong>{game.headers.White||'白方'}</strong><small>{board.isCheckmate()?'将死':board.isDraw()?'和棋':board.isCheck()?'将军':board.turn()==='w'?'白方走棋':'黑方走棋'}</small></div><span className="side-tag">白方</span></div>
 <div className="board-toolbar"><div><button className="icon" onClick={()=>setFlipped(!flipped)} title="翻转棋盘"><FlipVertical2 size={18}/></button><button className="icon" onClick={download} title="导出 PGN"><Download size={18}/></button><button className="icon" onClick={()=>navigator.clipboard.writeText(fen).then(()=>setNotice('FEN 已复制')).catch(()=>setNotice('无法访问剪贴板'))} title="复制 FEN"><Copy size={17}/></button></div><div className="move-navigation"><button className="icon" disabled={!cursor} onClick={()=>go(0)} aria-label="首步"><ChevronFirst/></button><button className="icon" disabled={!cursor} onClick={()=>go(cursor-1)} aria-label="上一步"><ChevronLeft/></button><span>{cursor} <em>/ {game.moves.length}</em></span><button className="icon" disabled={cursor===game.moves.length} onClick={()=>go(cursor+1)} aria-label="下一步"><ChevronRight/></button><button className="icon" disabled={cursor===game.moves.length} onClick={()=>go(game.moves.length)} aria-label="末步"><ChevronLast/></button></div></div><div className="board-tip"><span>✦</span> 点击棋子探索变化 · 升变默认为皇后</div><div className="game-result" role="status" hidden={!checkmate}><span className="result-symbol" aria-hidden="true">#</span><strong>将死 · {winner}获胜</strong><span>{board.turn()==='w'?'0–1':'1–0'}</span></div><div className="move-quality-legend" aria-label="走棋评价颜色图例">{[['best','最佳'],['good','好棋'],['inaccuracy','不够精确'],['mistake','失误'],['blunder','严重失误']].map(([grade,label])=><span key={grade}><i className={'legend-'+grade}/>{label}</span>)}</div></section>
 <Coach onReview={receiveReview} beforeFen={cursor?game.fens[cursor-1]:undefined} move={cursor?game.moves[cursor-1]:undefined} hint={activeHint} onClearHint={()=>setHint(null)} onSuggestion={suggestion=>{setBotMode(false);go(cursor-1);setHint(suggestion);}}/>
 <section className="analysis-column" aria-label="棋局分析与管理"><div className="drawer-heading"><h1>棋局分析</h1><p>{board.isCheckmate()?'将死':board.isDraw()?'和棋':board.isCheck()?'将军':board.turn()==='w'?'白方走棋':'黑方走棋'}</p></div><div className="bot-panel"><div className="bot-heading"><Bot size={20}/><strong>与机器人对弈</strong><span>STOCKFISH</span></div><div className="bot-options"><label>我的执子<select aria-label="我的执子" value={humanColor} disabled={botMode} onChange={e=>setHumanColor(e.target.value as 'w'|'b')}><option value="w">白方 · 先手</option><option value="b">黑方 · 后手</option></select></label><label>机器人难度<select aria-label="机器人难度" value={botSkill} disabled={botMode} onChange={e=>setBotSkill(+e.target.value)}><option value="0">入门</option><option value="5">休闲</option><option value="12">挑战</option><option value="20">大师</option></select></label></div>{botMode?<><p className="bot-status" role="status">{liveGame.isCheckmate()?(liveGame.turn()===humanColor?'机器人获胜，将死。':'你赢了，将死！'):liveGame.isDraw()?'对局结束：和棋':botError?'连接失败，可重试':botThinking?'机器人正在思考…':cursor!==game.moves.length?'正在复盘，回到最新局面继续':liveGame.turn()===humanColor?'轮到你走棋':'等待机器人走棋'}</p>{botError&&<div className="bot-error">{botError}<button onClick={()=>setBotRetry(n=>n+1)}>重试</button></div>}<div className="bot-buttons">{cursor!==game.moves.length&&<button onClick={()=>go(game.moves.length)}>返回对局</button>}<button onClick={startBot}>重新开始</button><button onClick={()=>{setBotMode(false);setBotThinking(false);setBotError('');}}>自由分析</button></div><small>查看教练建议并重走会转为自由分析。</small></>:<button className="button primary" onClick={startBot}>开始对弈</button>}</div><div className="drawer-actions"><button onClick={()=>{setInput('');setModal('import');}}><Upload size={17}/>导入</button><button onClick={library}><FolderOpen size={17}/>棋局库</button><button onClick={()=>setFlipped(!flipped)}><FlipVertical2 size={17}/>翻转</button><button onClick={download}><Download size={17}/>导出</button><button onClick={()=>{setBotMode(false);setGame(initial);setCursor(0);setTitle('歌剧院之局');setSelected(null);setHint(null);}}><BookOpen size={17}/>经典棋局</button><button onClick={()=>{setBotMode(false);setGame({moves:[],fens:[new Chess().fen()],headers:{}});setCursor(0);setTitle('新棋局');setSelected(null);setHint(null);}}><Plus size={17}/>新棋局</button></div><div className="drawer-navigation"><button className="icon" disabled={!cursor} onClick={()=>go(0)} aria-label="跳至开局"><ChevronFirst/></button><button className="icon" disabled={!cursor} onClick={()=>go(cursor-1)} aria-label="后退一步" aria-keyshortcuts="ArrowLeft" title="后退一步（←）"><ChevronLeft/></button><span>{cursor} / {game.moves.length}</span><button className="icon" disabled={cursor===game.moves.length} onClick={()=>go(cursor+1)} aria-label="前进一步" aria-keyshortcuts="ArrowRight" title="前进一步（→）"><ChevronRight/></button><button className="icon" disabled={cursor===game.moves.length} onClick={()=>go(game.moves.length)} aria-label="跳至末步"><ChevronLast/></button><button className="icon" title="复制当前 FEN" onClick={()=>navigator.clipboard.writeText(fen).then(()=>setNotice('FEN 已复制')).catch(()=>setNotice('无法访问剪贴板'))}><Copy size={17}/></button></div><div className="panel engine-panel"><div className="panel-header"><div className="panel-title"><Zap size={19}/>引擎分析 <span className="tag">STOCKFISH</span></div><button className={'toggle '+(enabled?'on':'')} role="switch" aria-checked={enabled} aria-label="开启引擎" onClick={()=>setEnabled(!enabled)}><span/></button></div><div className="engine-score"><div><strong>{evaluation(lines[0])}</strong><span>{!enabled?'引擎已暂停':busy?'正在计算局面…':error?'等待连接引擎':board.isGameOver()?'棋局已结束':lines.length?(score>0.3?'白方稍占优势':score<-.3?'黑方稍占优势':'局面均势'):'等待分析'}</span></div><div className="depth"><span className={busy?'pulse':''}/>{busy?'分析中':'深度'} {lines[0]?.depth||depth}</div></div><div className="variations">{error?<div className="engine-error">{error}<small>启动 Docker 服务后会自动提供真实引擎分析。</small></div>:lines.length?lines.map((l,i)=><div className="variation" key={i}><span className={'line-score '+(i===0?'best':'')}>{evaluation(l)}</span><div><span className="line-label">{i===0?'最佳路线':'候选路线 '+(i+1)}</span><p>{l.moves.join('  ')}</p></div></div>):<div className="engine-empty">{busy?'Stockfish 正在搜索最佳路线…':enabled?'当前没有可用路线':'开启引擎，探索最佳走法'}</div>}</div><div className="engine-settings"><span><Settings2 size={14}/>分析深度</span><select aria-label="分析深度" value={depth} onChange={e=>setDepth(+e.target.value)}><option value="12">12 · 快速</option><option value="16">16 · 标准</option><option value="20">20 · 深入</option><option value="22">22 · 精细</option></select></div></div>
 <div className="panel moves-panel"><div className="tabs"><button className={tab==='moves'?'chosen':''} onClick={()=>setTab('moves')}><Layers size={17}/>走棋记录</button><button className={tab==='position'?'chosen':''} onClick={()=>setTab('position')}><Search size={17}/>局面信息</button><span>{Math.ceil(game.moves.length/2)} 回合</span></div>{tab==='moves'?<div className="move-list"><div className="move-list-header"><span>回合</span><span>白方</span><span>黑方</span></div>{!game.moves.length?<div className="engine-empty">在棋盘上走出第一步</div>:Array.from({length:Math.ceil(game.moves.length/2)},(_,i)=><div className="move-row" key={i}><span>{i+1}.</span>{[0,1].map(j=><button key={j} className={cursor===i*2+j+1?'current':''} onClick={()=>go(i*2+j+1)} disabled={!game.moves[i*2+j]}>{game.moves[i*2+j]||'—'}{cursor===i*2+j+1&&<span className="move-dot"/>}</button>)}</div>)}</div>:<div className="position-info"><label>当前局面 · FEN</label><code>{fen}</code><p>轮到{board.turn()==='w'?'白方':'黑方'}走棋 · {board.moves().length} 种合法走法</p><p>点击棋子显示合法落点，复盘后走棋将创建新的主线。</p></div>}<div className="save-row"><input aria-label="棋局名称" value={title} onChange={e=>setTitle(e.target.value.slice(0,160))}/><button className="icon" onClick={save} title="保存棋局"><Save size={18}/></button></div></div>
 <button className="button primary" onClick={save}><Save size={18}/>保存分析棋局</button><div className="insight"><span>♞</span><div><strong>好棋，源于对局面的理解。</strong><p>试着走出不同的变化，找到属于你的最佳一步。</p></div></div></section></div><footer><span>KNIGHTLAB <i> / </i> 为热爱思考的棋手而造</span><span>Powered by Stockfish <span className="footer-dot">·</span> 开源国际象棋引擎</span></footer></main>

 {drag&&<div className="dragged-piece" style={{left:drag.x,top:drag.y,width:drag.size,height:drag.size}}><ChessPiece type={drag.type} color={drag.color}/></div>}{notice&&<div className="toast" role="status">{notice}</div>}{modal&&<div className="modal-backdrop" onClick={()=>setModal(null)}><div className="modal" role="dialog" aria-modal="true" aria-label={modal==='import'?'导入棋局':'我的棋局'} onClick={e=>e.stopPropagation()}><div className="modal-title"><h2>{modal==='import'?'导入棋局':'我的棋局'}</h2><button className="icon" onClick={()=>setModal(null)} aria-label="关闭"><X/></button></div>{modal==='import'?<><p>粘贴 PGN 棋谱或 FEN 局面，开始你的分析。</p><div className="import-tabs"><button className={format==='pgn'?'chosen':''} onClick={()=>setFormat('pgn')}>PGN 棋谱</button><button className={format==='fen'?'chosen':''} onClick={()=>setFormat('fen')}>FEN 局面</button></div><textarea aria-label="棋谱内容" value={input} onChange={e=>setInput(e.target.value)} placeholder={format==='pgn'?'1. e4 e5 2. Nf3 Nc6 …':'粘贴完整 FEN 字符串'}/><label className="file-upload"><Upload size={16}/>选择 PGN 文件<input type="file" accept=".pgn,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)f.text().then(setInput);}}/></label><button className="button primary" disabled={!input.trim()} onClick={()=>load(input,format==='fen')}>载入并分析</button><button className="text-button" onClick={()=>{setBotMode(false);setGame({moves:[],fens:[new Chess().fen()],headers:{}});setCursor(0);setTitle('新棋局');setModal(null);}}>从初始局面开始</button></>:<div className="library-list">{saved.length?saved.map(g=><button key={g.id} onClick={()=>{load(g.pgn);setTitle(g.title);}}><FolderOpen size={20}/><span><strong>{g.title}</strong><small>{new Date(g.created_at+'Z').toLocaleString('zh-CN')}</small></span><ChevronRight size={18}/></button>):<p>尚无已保存的棋局。连接后端后可保存并查看。</p>}</div>}</div></div>}
 </div>;
}
