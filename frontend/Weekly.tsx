import {teamName} from './league'
import React,{useState,useEffect} from 'react'
import {Gate,returnLink} from './Account'
import {weeks,lineup,names,league} from './league'
import {playing,send,type Game} from './Shared'
import {blank,result,started} from './Scores'
import {cards} from './Matchup'
import './members.css'

type Slot={player?:string,matchup:number,pair:number,side:number}
type Opening=Slot & {id:number,status:string,author:string,note:string,substitute:string}
type WeekData={role:string,team:number|null,games:Record<number,Game>,board:Opening[],username:string,golfer:string}
type Props={w:number,data:WeekData}
export function Weekly({page,w}:{page:string,w:number}){
 const [data,set]=useState<WeekData>()
 const [error,note]=useState('')
 const [login,gate]=useState(false)
 useEffect(()=>{
 let seq=0
 async function load(){
 const id=++seq
 try{
 const r=await fetch('/api/week/'+(w+1),{cache:'no-store'})
 if(r.status===401){gate(true);return}
 if(!r.ok)throw Error()
 const json=await r.json()
 if(seq===id){set(json);note('')}
 }catch{note('Could not refresh. Retrying…')}
 }
 load()
 const timer=setInterval(()=>{if(!document.hidden)load()},10000)
 return ()=>clearInterval(timer)
 },[w])
 if(login)return <Gate/>
 const results=page==='Results'
 const request=page==='Request a substitute'
 return <>
 <div className="weekbar"><label>Week<select value={w} onChange={e=>location.assign(location.pathname+'?week='+(Number(e.target.value)+1))}>{weeks.map((week,i)=><option key={i} value={i}>Week {i+1} · {week.date}</option>)}</select></label>
 <a href={'/schedule?week='+(w+1)}>Schedule →</a></div>
 {error&&<p role="alert">{error}</p>}
 {!data?<p>Loading…</p>:results?<Results data={data} w={w}/>:<Board data={data} w={w} request={request}/>}</>
}

function Results({w,data}:Props){
 const [query,search]=useState('')
 const [team,filter]=useState(0)
 const [sort,order]=useState('Team')
 const [sample,demo]=useState(false)
 const rows=weeks[w].matches.flatMap(m=>{
  const game=data.games[m.a]
  const off=m.nine==='Front'?0:9
  return playing(m,w,game).flatMap((pair,i)=>{
   const saved=game.pairs[i]
   const points=6+(i+m.a)%7
   const draft=sample?{...blank(),gross:[String(33+pair.left.hcp+(m.a+i)%8),String(33+pair.right.hcp+(m.b+i)%7)],points:[String(points),String(18-points)]}:saved.draft||blank()
   const r=result(draft,pair,cards[m.course].rank.slice(off,off+9),cards[m.course].par.slice(off,off+9).reduce((a,b)=>a+b,0))
   return [pair.left,pair.right].map((p,j)=>({
    name:p.name,Team:j?m.b:m.a,hcp:p.hcp,Gross:r.gross[j]?+r.gross[j]:null,Net:r.net[j],
    Points:r.total===null?null:j?20-r.total:r.total,sub:saved.subs[j],course:m.course,match:m.a,
    outcome:draft.exception||'normal',progress:draft.detail?draft.holes.filter(row=>row[j]).length:0
   }))
  })
 })
 const list=rows.filter(r=>(!team||team===r.Team)&&r.name.toLowerCase().includes(query.toLowerCase().trim()))
 list.sort((a,b)=>sort==='Name'?a.name.localeCompare(b.name):sort==='Points'?(b.Points??-1)-(a.Points??-1):sort==='Net'?(a.Net??999)-(b.Net??999):sort==='Gross'?(a.Gross??999)-(b.Gross??999):a.Team-b.Team)
 const posted=list.filter(r=>r.Gross!==null)
 const low=(key:'Net'|'Gross')=>posted.length?Math.min(...posted.map(r=>r[key]!)):'—'
 return <div className="results">
 <p>{weeks[w].cancelled?'Canceled · No official points':weeks[w].final?'Official results':'In progress · Scores may change'}</p>
 {league.key==='preview-2027'&&!weeks[w].final&&<div className="methods"><button aria-pressed={!sample} onClick={()=>demo(false)}>Saved scores</button><button aria-pressed={sample} onClick={()=>demo(true)}>Example scores</button></div>}
 {sample&&<p className="exampleNote">Illustrative scores · Unsaved</p>}
 <div className="metrics"><span>Reported<b>{posted.length} / {list.length}</b></span><span>Low gross<b>{low('Gross')}</b></span><span>Low net<b>{low('Net')}</b></span></div>
 <div className="tools"><input type="search" aria-label="Search golfer" placeholder="Find a golfer" value={query} onChange={e=>search(e.target.value)}/>
 <select aria-label="Team" value={team} onChange={e=>filter(+e.target.value)}><option value={0}>All teams</option>{Array.from({length:names.length},(_,i)=><option key={i} value={i+1}>{teamName(i+1)}</option>)}</select>
 <select aria-label="Sort results" value={sort} onChange={e=>order(e.target.value)}>{['Team','Name','Gross','Net','Points'].map(x=><option key={x} value={x}>By {x.toLowerCase()}</option>)}</select></div>
 <small>Dash = pending · Select a golfer for details.</small>
 {!list.length&&<p>No matching golfers.</p>}
 <div className="scoreRow titleRow"><span>Golfer</span><span>HCP</span><span>Gross</span><span>Net</span><span>Pts</span></div>
 {list.map(r=><a className="scoreRow" key={r.name} href={'/matchup?week='+(w+1)+'&match='+r.match}>
 <span>{r.name}{r.sub?' · Sub':''}<small>{teamName(r.Team)} · {r.course}{r.outcome!=='normal'&&' · '+r.outcome.replace(/[01]$/,'')}{r.progress>0&&r.progress<9?' · '+r.progress+'/9':''}</small></span>
 <span>{r.hcp}</span><b>{r.Gross??'—'}</b><b>{r.Net??'—'}</b><span>{r.Points??'—'}</span></a>)}
 </div>
}

function Board({w,data,request}:Props & {request:boolean}){
 const [message,set]=useState('')
 const [busy,wait]=useState(false)
 const base='/api/week/'+(w+1), back='/substitutes?week='+(w+1)
 const params=new URLSearchParams(location.search)
 const [team,choose]=useState(data.role==='Admin'?Number(params.get('team'))||data.team||1:data.team||1)
 const matches=weeks[w].matches
 const m=matches.find(m=>m.a===team||m.b===team)||matches[0]
 const side=Number(m.b===team)
 const status=(s:Slot)=>{
 const match=matches.find(m=>m.a===s.matchup)!
 const pair=data.games[match.a].groups[s.pair]
 const golfer=s.side?pair.right:pair.left
 return {golfer:s.player?{...golfer,name:s.player}:golfer,match,team:s.side?match.b:match.a,time:pair.time}
 }
 async function post(path:string,body:unknown){
 wait(true);set('')
 try{await send(base+path,body);location.assign(back)}catch(e){set((e as Error).message);wait(false)}
 }
 const slots=data.games[m.a].groups.flatMap((p,i)=>{
 const current=data.games[m.a].pairs[i]
 if(!data.games[m.a].rights.manage[side]&&data.golfer!==(side?p.right:p.left).name)return []
 if(started(current.draft)||current.subs[side]||data.board.some(r=>r.status==='Open'&&r.matchup===m.a&&r.pair===i&&r.side===side))return []
 return [{i,p:side?p.right:p.left,time:p.time}]
 })
 if(request&&(weeks[w].final||weeks[w].cancelled))return <p>This week is closed.</p>
 if(request&&params.has('player')&&!slots.some(s=>s.p.name===params.get('player')))return <p>This golfer is no longer available for a request. <a href={'/lineups?team='+team}>Review lineups →</a></p>
 if(request)return <form className="account" onSubmit={e=>{
 e.preventDefault()
 const v=new FormData(e.currentTarget)
 post('/open',{player:slots.find(s=>s.i===Number(v.get('pair')))?.p.name,matchup:m.a,pair:Number(v.get('pair')),side,note:v.get('note')})
 }}>
 <h3>Week {w+1} · {weeks[w].date}</h3><p>Request coverage before scoring starts.</p>
 <label>Team<select disabled={params.has("player")||data.role!=='Admin'} value={team} onChange={e=>choose(+e.target.value)}>{Array.from({length:names.length},(_,i)=><option key={i} value={i+1}>{teamName(i+1)}</option>)}</select></label>
 <p>{m.course} · {m.nine} nine · vs {teamName(side?m.a:m.b)}</p>
 {slots.length?<><label>Golfer needing coverage<select name="pair" key={team} defaultValue={slots.find(s=>s.p.name===params.get("player"))?.i??slots[0].i}>{slots.map(s=><option key={s.i} value={s.i}>{s.p.name} · {s.time}</option>)}</select></label>
 <label>Note (optional)<textarea name="note" maxLength={240}/></label>
 <p>This posts to the league board. Eligible golfers who opted in are added to the league email queue.</p>
 <button className="primary" disabled={busy}>Post request</button></>:<p>No unfilled, unstarted slots available.</p>}
 {message&&<p role="alert">{message}</p>}<a href={back}>Back to requests</a></form>
 const open=data.board.filter(s=>s.status==='Open')
 return <div className="coverage">
 {!weeks[w].final&&!weeks[w].cancelled&&<a className="primary" href={'/substitutes/request?week='+(w+1)}>Request a substitute</a>}
 <p>Claim as <a href={'/account'}>{data.golfer||'Awaiting golfer link'} ↗</a></p>
 {message&&<p role="alert">{message}</p>}
 <h3>Open requests · {open.length}</h3>
 {!open.length&&<p>No open requests for {weeks[w].date}.</p>}
 {open.map(s=>{
 const info=status(s), match=info.match
 const eligible=data.games[s.matchup].available.some(p=>p.name===data.golfer)
 const text='Can you cover for '+info.golfer.name+' on '+weeks[w].date+' at '+info.time+'? '+match.course+', '+match.nine+' nine. '+s.note+' '+location.origin+back
 return <article key={s.id}><b>{teamName(info.team)} · {info.golfer.name}</b>
 <p>{match.course} · {match.nine} nine · {info.time}</p><p>{s.note}</p><small>Posted by {s.author}</small>
 {s.author===data.username||data.games[s.matchup].rights.manage[s.side]?<div className="identity"><a href={'mailto:?subject=White%20Tee%20substitute&body='+encodeURIComponent(text)}>Draft email</a>
 <button disabled={busy} onClick={()=>post('/requests/'+s.id+'/cancel',{})}>Cancel request</button></div>:
 eligible?<button className="primary" disabled={busy} onClick={()=>post('/requests/'+s.id+'/claim',{})}>Claim as {data.golfer}</button>:<p>Only available off-week golfers from another matchup can claim this spot.</p>}
 </article>})}
 <h3>Request history</h3>
 {data.board.filter(s=>s.status!=='Open').map(s=><a className="row" key={s.id} href={'/matchup?week='+(w+1)+'&match='+s.matchup}>{status(s).golfer.name} · {s.status}{s.substitute?' by '+s.substitute:''} →</a>)}
 </div>
}

