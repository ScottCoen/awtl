import {teamName} from './league'
import {league} from './league'
import {Gate} from './Account'
import React,{useState} from 'react'
import {cards,lineup,allocation,strokesOn,type Match} from './Matchup'
import './scores.css'

type Pair=ReturnType<typeof lineup>[number]
export type Draft={exception?:string,detail:boolean,gross:string[],points:string[],holes:string[][]}
export const blank=():Draft=>({detail:false,gross:['',''],points:['',''],holes:Array.from({length:9},()=>['',''])})
const valid=(x:string,min:number,max:number)=>/^\d{1,2}$/.test(x)&&+x>=min&&+x<=max
const award=(a:number,b:number)=>a<b?2:a>b?0:1
const sum=(v:number[])=>v.reduce((a,b)=>a+b,0)

export function result(d:Draft,p:Pair,ranks:number[],par=36){
 const diff=p.left.hcp-p.right.hcp
 const holes=d.holes.map(([a,b],i)=>{
   const relief=strokesOn(ranks,ranks[i],Math.abs(diff))
   const x=diff>0?relief:0,y=diff<0?relief:0
   let points:number|null=null
   if(a&&b){
     if(a==='P'&&b==='P')points=1
     else if(a==='P'&&b==='10')points=0
     else if(b==='P'&&a==='10')points=2
     else points=award(Number(a==='P'?10:a)-x,Number(b==='P'?10:b)-y)
   }
   return {points,relief:[x,y]}
 })
 const finished=holes.every(h=>h.points!==null)
 const gross=d.detail?[0,1].map(j=>d.holes.every(h=>h[j])?String(sum(d.holes.map(h=>h[j]==='P'?10:+h[j]))):''):d.gross
 const first=sum(holes.map(h=>h.points??0))
 const points=d.detail?(finished?[String(first),String(18-first)]:['','']):d.points
 const net=gross.map((v,i)=>valid(v,9,90)?+v-[p.left.hcp,p.right.hcp][i]:null)

 const kind=d.exception||'normal'
 if(kind!=='normal'){
   const missing=Number(kind.slice(-1)),present=1-missing
   const bonus=kind.startsWith('late')?2*missing:null
   let total=kind==='weather'?10:null
   if(net[present]!=null){
     const delta=net[present]-par
     const win=delta<=-4?17:delta===-3?16:delta===-2?15:delta<=2?14:Math.max(10,16-delta)
     if(kind.startsWith('absent'))total=present?20-win:win
     else if(bonus!==null&&valid(points[0],0,18))total=+points[0]+bonus
   }
   return {holes,gross,points,net,bonus,total}
 }
 const bonus=net[0]===null||net[1]===null?null:award(net[0],net[1])
 const total=bonus!==null&&points.every(x=>valid(x,0,18))&&+points[0]+ +points[1]===18?+points[0]+bonus:null
 return {holes,gross,points,net,bonus,total}
}
import {useGame,playing,send,endpoint,Audit,type Game,type Entry} from './Shared'
export default function Scores({m,w,mode,date}:{m?:Match,w:number,mode:number,date:string}){
 const {game,offline,refresh}=useGame(w,m)
 if(!m)return <a href="/schedule">Select a scheduled match</a>
 const back='/matchup?week='+(w+1)+'&match='+m.a
 if(mode===3)return <p>Play canceled. <a href={back}>View matchup</a></p>
 if(!game)return <p>{offline?'Reconnecting…':'Loading scores…'}</p>
 if(!game.username)return <Gate/>
 return <Editor key={game.username} game={game} offline={offline} refresh={refresh} m={m} w={w} date={date} back={back}/>
}
export function started(d?:Draft|null){
 return d&&[d.exception&&d.exception!=='normal',...d.gross,...d.points,...d.holes.flat()].some(Boolean)
}
function Editor({m,w,date,back,game,offline,refresh}:{m:Match,w:number,date:string,back:string,game:Game,offline:boolean,refresh:()=>Promise<void>}){
 const original=game.groups
 const offset=m.nine==='Front'?0:9
 const course=cards[m.course]
 const ranks=course.rank.slice(offset,offset+9)
 const storage='working:'+league.key+':'+game.username+endpoint(w,m)+original.map(g=>g.left.name+g.right.name).join()
 const [edits,set]=useState<Record<number,Entry>>(()=>JSON.parse(sessionStorage.getItem(storage)||'{}'))
 const [busy,wait]=useState(-1)
 const [message,note]=useState('')
 const dirty=Object.keys(edits).length>0
 React.useEffect(()=>{
  function guard(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
  if(dirty)window.addEventListener('beforeunload',guard)
  return ()=>window.removeEventListener('beforeunload',guard)
 },[dirty])
 function stage(i:number,entry?:Entry){
   const next={...edits}
   if(entry)next[i]=entry
   else delete next[i]
   sessionStorage.setItem(storage,JSON.stringify(next))
   set(next)
   note('')
 }
 const pairs=game.pairs.map((p,i)=>edits[i]||p)
 const groups=playing(m,w,{...game,pairs})
 const drafts=pairs.map(p=>p.draft||blank())
 function update(i:number,d:Draft){stage(i,{...pairs[i],draft:d})}
 async function commit(i:number){
   wait(i);note('')
   try{
    await send(endpoint(w,m)+'/'+i,{...pairs[i],draft:drafts[i],players:[original[i].left.name,original[i].right.name],username:game.username},'PUT')
    await refresh()
    stage(i)
    note('Match '+(i+1)+' saved.')
   }catch(e){note((e as Error).message);await refresh()}
   finally{wait(-1)}
 }

 const results=groups.map((g,i)=>result(drafts[i],g,ranks,sum(course.par.slice(offset,offset+9))))
 const completed=results.filter(r=>r.total!==null)
 const left=sum(completed.map(r=>r.total!))
 const right=completed.length*20-left
 return <div className="scoring">
 <a href={back}>← {teamName(m.a)} vs {teamName(m.b)} · View matchup</a>
 <p>Week {w+1} · {date} · {m.course} · {m.nine} nine</p>
 <div className="board" aria-live="polite">
 <b>{teamName(m.a)}<strong>{left}</strong></b><span>{completed.length}/4 complete<br/>{completed.length===4?'Final preview':'Completed pairs only'}</span><b>{teamName(m.b)}<strong>{right}</strong></b></div>
 <div className="identity"><b>{game.username}</b><button disabled={dirty||busy!==-1} onClick={async()=>{await send('/api/logout',{});location.reload()}}>Sign out</button></div>
 <p role="status">{offline?'Connection lost. Retrying…':message||'Shared preview · Save each pair to sync with other phones.'}</p>
 <Audit game={game} m={m} w={w}/>
 <p>Enter both gross scores and either golfer’s hole points. Or score all nine holes for that pair. Each method keeps its own entries. Only the selected method counts.</p>
 <a href={"/results?week="+(w+1)}>View weekly results →</a><fieldset disabled={busy!==-1}>
 {groups.map((pair,i)=>{
 const changed=pairs[i].version!==game.pairs[i].version
 const swapping=pairs[i].subs.some((v,j)=>v!==game.pairs[i].subs[j])
 const last=game.history.find(e=>e.pair===i)
 const d=drafts[i],r=results[i],players=[pair.left,pair.right]
 if(!game.rights.score[i])return <article key={i}>Match {i+1} · {pair.left.name} vs {pair.right.name}<small>Read only</small></article>
 const change=(patch:Partial<Draft>)=>update(i,{...d,...patch})
 function quick(j:number,field:'gross'|'points',v:string){
   const next=[...d[field]]
   next[j]=v
   if(field==='points')next[1-j]=valid(v,0,18)?String(18- +v):''
   change({[field]:next})
 }
 return <article key={i}>
 <div className="stripe">Match {i+1} · {pair.time}<b>{r.total===null?'Incomplete':r.total+' – '+(20-r.total)+' pts'}</b></div>
 {game.rights.manage.some(Boolean)&&<details className="swap"><summary>Change player / substitute</summary>
 {started(d)||started(game.pairs[i].draft)?<p>Players lock after score entry. Clear both scoring methods and save before changing players.</p>:<>
 <small>Choose an available off-week golfer from another matchup. Save the lineup before scoring.</small>
 {[original[i].left,original[i].right].map((p,j)=><label key={j}>{teamName(j?m.b:m.a)}
 <select disabled={!game.rights.manage[j]} value={pairs[i].subs[j]} onChange={e=>{
 const subs=[...pairs[i].subs];subs[j]=e.target.value
 stage(i,{...pairs[i],subs})
 }}>
 <option value="">{p.name} · Original</option>
 {game.pool.filter(sub=>sub.name===pairs[i].subs[j]||sub.name===game.pairs[i].subs[j]||game.available.some(a=>a.name===sub.name)&&!pairs.some(p=>p.subs.includes(sub.name))).map(sub=><option value={sub.name} key={sub.name}>{sub.name} · HCP {sub.hcp} · {teamName(sub.team)}{sub.forward?' · Forward tees':''}</option>)}
 </select></label>)}</>}
 </details>}
 {pairs[i].subs.map((name,j)=>name&&<small key={j}>{name} replaces {j?original[i].right.name:original[i].left.name}</small>)}
 {changed&&<p role="alert">A newer version is saved. Your edits are still shown. Check scoring activity, then load the saved version to re-enter any missing changes.</p>}
 <fieldset disabled={swapping||changed}>

 {(game.rights.manage.some(Boolean)||d.exception&&d.exception!=='normal')&&<label>Outcome
 <select disabled={!game.rights.manage.some(Boolean)} value={d.exception||'normal'} onChange={e=>{if(!started(d)||confirm('Clear this pair’s inputs and switch outcome? Save to apply.'))change({...blank(),exception:e.target.value})}}>
 <option value="normal">Standard match</option><option value="weather">Weather · split 10–10</option>
 {players.map((p,j)=><optgroup label={p.name} key={j}><option value={'absent'+j}>{p.name} · No show</option><option value={'late'+j}>{p.name} · Late arrival</option></optgroup>)}</select></label>}
 {d.exception?.startsWith('late')&&<p>Enter the opponent’s gross and agreed hole points including forfeits.</p>}
 <div hidden={!!d.exception&&d.exception!=='normal'}><div className="methods">{['Quick entry','Hole by hole'].map((v,j)=><button key={v} aria-pressed={d.detail===!!j} onClick={()=>change({detail:!!j})}>{v}</button>)}</div></div>
 <div className="twins">{players.map((p,j)=><div key={p.name}><b>{p.name}</b><small>{teamName(j?m.b:m.a)} · Flight {p.flight} · HCP {p.hcp}</small><small className={p.forward?'teeForward':''}>{p.forward?'Forward tees':'White tees'}</small></div>)}</div>
 <p>{allocation(ranks,offset,pair.left,pair.right)}</p>
 {d.detail?<><small>Enter actual strokes. We subtract any strokes shown below a score when deciding who wins the hole. A pickup counts as 10 and loses to a holed 10.</small>
 <div className="holeLine"><b>Hole</b><b>{pair.left.name.split(' ')[0]}</b><b>{pair.right.name.split(' ')[0]}</b><b>Pts</b></div>
 {r.holes.map((h,k)=><div key={k} className="holeLine">
 <div><b>{offset+k+1}</b><small>Par {course.par[offset+k]}</small></div>
 {players.map((p,j)=><label key={j}>
 <select aria-label={p.name+' hole '+(offset+k+1)+(h.relief[j]?', receives '+h.relief[j]+' handicap strokes':'')} value={d.holes[k][j]} onChange={e=>{
 const holes=d.holes.map(row=>[...row]);holes[k][j]=e.target.value;change({holes})
 }}><option value="">–</option>{Array.from({length:10},(_,s)=><option key={s}>{s+1}</option>)}<option value="P">Pick up</option></select>
 {h.relief[j]>0&&<span className="strokeNote">Gets {h.relief[j]} {h.relief[j]===1?'stroke':'strokes'}{d.holes[k][j]&&d.holes[k][j]!=='P'&&<b>Net {Number(d.holes[k][j])-h.relief[j]}</b>}</span>}</label>)}
 <b>{h.points===null?'–':h.points+'–'+(2-h.points)}</b></div>)}</>:null}
 <div className="twins">{players.map((p,j)=><div key={j}>
 {(['gross','points'] as const).map(field=>{
 if(d.exception==='weather'||field==='gross'&&d.exception?.endsWith(String(j))||field==='points'&&d.exception?.startsWith('absent'))return null
 const val=r[field][j],min=field==='gross'?9:0,max=field==='gross'?90:18
 const label=field==='gross'?'Gross':'Hole points'
 return d.detail?<div key={field}>{label} <b>{val||'–'}</b></div>:<label key={field}>{label}
 <input inputMode="numeric" aria-label={p.name+' '+label} value={val} placeholder={min+'–'+max} onChange={e=>quick(j,field,e.target.value)}/>
 {val&&!valid(val,min,max)&&<small className="warn">Use {min}–{max}</small>}</label>
 })}
 <div>Net <b>{r.net[j]??'–'}</b></div>
 <div>Low net pts <b>{r.bonus===null?'–':j?2-r.bonus:r.bonus}</b></div>
 <div>Total <b>{r.total===null?'–':j?20-r.total:r.total}</b></div>
 </div>)}</div>
 </fieldset>
 <div className="savebar">
 <button className="primary" disabled={!edits[i]||changed||busy!==-1} onClick={()=>commit(i)}>{busy===i?'Saving…':swapping?'Save substitution':'Save match '+(i+1)}</button>
 {edits[i]&&<button onClick={()=>stage(i)}>{changed?'Discard mine and load saved':'Discard changes'}</button>}
 </div>
 <small>{edits[i]?'Unsaved on this phone':last?'Saved by '+last.username+' · '+new Date(last.recorded).toLocaleString():'No scores saved'}</small>
 {message&&edits[i]&&<p role="status">{message}</p>}
 </article>

 })}
 </fieldset><a href={back}>Return to matchup</a>
 </div>
}



