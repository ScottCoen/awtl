import React,{useState} from 'react'
import {cards,lineup,allocation,strokesOn,type Match} from './Matchup'
import './scores.css'

type Pair=ReturnType<typeof lineup>[number]
type Draft={detail:boolean,gross:string[],points:string[],holes:string[][]}
const blank=():Draft=>({detail:false,gross:['',''],points:['',''],holes:Array.from({length:9},()=>['',''])})
const valid=(x:string,min:number,max:number)=>/^\d{1,2}$/.test(x)&&+x>=min&&+x<=max
const award=(a:number,b:number)=>a<b?2:a>b?0:1
const sum=(v:number[])=>v.reduce((a,b)=>a+b,0)

function result(d:Draft,p:Pair,ranks:number[]){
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
 const bonus=net[0]===null||net[1]===null?null:award(net[0],net[1])
 const total=bonus!==null&&points.every(x=>valid(x,0,18))&&+points[0]+ +points[1]===18?+points[0]+bonus:null
 return {holes,gross,points,net,bonus,total}
}
export default function Scores({m,w,mode,date}:{m?:Match,w:number,mode:number,date:string}){
 if(!m)return <a href="/schedule">Select a scheduled match</a>
 const back='/matchup?week='+(w+1)+'&match='+m.a
 if(mode===3)return <p>Play canceled. <a href={back}>View matchup</a></p>
 return <Editor m={m} w={w} mode={mode} date={date} back={back}/>
}

function Editor({m,w,mode,date,back}:{m:Match,w:number,mode:number,date:string,back:string}){
 const groups=lineup(m,w,mode)
 const offset=m.nine==='Front'?0:9
 const course=cards[m.course]
 const ranks=course.rank.slice(offset,offset+9)
 const key=['wtl-demo-v2',w,m.a,m.b,m.course,offset,...groups.map(p=>p.left.name+'/'+p.right.name)].join(':')
 const [drafts,set]=useState<Draft[]>(()=>JSON.parse(localStorage.getItem(key)||'null')??groups.map(blank))
 const [failed,error]=useState(false)
 function update(i:number,d:Draft){
   const next=drafts.map((v,k)=>k===i?d:v)
   set(next)
   try{localStorage.setItem(key,JSON.stringify(next));error(false)}catch{error(true)}
 }
 const results=groups.map((g,i)=>result(drafts[i],g,ranks))
 const completed=results.filter(r=>r.total!==null)
 const left=sum(completed.map(r=>r.total!))
 const right=completed.length*20-left
 return <div className="scoring">
 <a href={back}>← Team {m.a} vs Team {m.b} · View matchup</a>
 <p>Week {w+1} · {date} · {m.course} · {m.nine} nine</p>
 <div className="board" aria-live="polite">
 <b>Team {m.a}<strong>{left}</strong></b><span>{completed.length}/4 complete<br/>{completed.length===4?'Final preview':'Completed pairs only'}</span><b>Team {m.b}<strong>{right}</strong></b></div>
 <p role="status">{failed?'Could not save. Keep this page open.':'Demo · Automatically saved in this browser only.'}</p>
 <p>Enter both gross scores and either golfer’s hole points. Or score all nine holes for that pair. Each method keeps its own entries. Only the selected method counts.</p>
 {groups.map((pair,i)=>{
 const d=drafts[i],r=results[i],players=[pair.left,pair.right]
 const change=(patch:Partial<Draft>)=>update(i,{...d,...patch})
 function quick(j:number,field:'gross'|'points',v:string){
   const next=[...d[field]]
   next[j]=v
   if(field==='points')next[1-j]=valid(v,0,18)?String(18- +v):''
   change({[field]:next})
 }
 return <article key={i}>
 <div className="stripe">Match {i+1} · {pair.time}<b>{r.total===null?'Incomplete':r.total+' – '+(20-r.total)+' pts'}</b></div>
 <div className="methods">{['Quick entry','Hole by hole'].map((v,j)=><button key={v} aria-pressed={d.detail===!!j} onClick={()=>change({detail:!!j})}>{v}</button>)}</div>
 <div className="twins">{players.map((p,j)=><div key={p.name}><b>{p.name}</b><small>Team {j?m.b:m.a} · HCP {p.hcp}</small></div>)}</div>
 <p>{allocation(ranks,offset,pair.left,pair.right)}</p>
 {d.detail?<><small>Pick up counts as 10. A holed 10 beats a pickup. + marks strokes received.</small>
 <div className="holeLine"><b>Hole</b><b>{pair.left.name.split(' ')[0]}</b><b>{pair.right.name.split(' ')[0]}</b><b>Pts</b></div>
 {r.holes.map((h,k)=><div key={k} className="holeLine">
 <div><b>{offset+k+1}</b><small>Par {course.par[offset+k]}</small></div>
 {players.map((p,j)=><label key={j}>{h.relief[j]>0&&<em>+{h.relief[j]}</em>}
 <select aria-label={p.name+' hole '+(offset+k+1)} value={d.holes[k][j]} onChange={e=>{
 const holes=d.holes.map(row=>[...row]);holes[k][j]=e.target.value;change({holes})
 }}><option value="">–</option>{Array.from({length:10},(_,s)=><option key={s}>{s+1}</option>)}<option value="P">Pick up</option></select></label>)}
 <b>{h.points===null?'–':h.points+'–'+(2-h.points)}</b></div>)}</>:null}
 <div className="twins">{players.map((p,j)=><div key={j}>
 {(['gross','points'] as const).map(field=>{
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
 </article>
 })}
 <a href={back}>Return to matchup</a>
 </div>
}

