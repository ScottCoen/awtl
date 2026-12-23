import React from 'react'
import {useGame,playing} from './Shared'
import {Printer} from 'lucide-react'
import './match.css'

export const cards={
 'Door Creek':{
  source:'https://golfimprovement.ai/course/11397-door-creek-golf-course',
  rank:[11,1,5,3,15,7,9,17,13,2,18,8,12,16,6,10,4,14],
  par:[4,4,4,5,3,4,4,3,4,4,3,4,4,3,5,4,5,4],
  yards:[344,374,334,499,114,386,410,159,315,388,177,365,314,137,484,399,486,378]},
 'The Bridges':{
  source:'https://www.golfthebridges.com/aboutus/course-info-scorecard/',
  rank:[9,1,15,11,13,5,7,17,3,6,4,16,10,8,2,18,12,14],
  par:[4,5,3,4,4,4,4,3,5,4,5,3,4,4,5,3,4,4],
  yards:[331,510,148,325,308,382,344,138,547,360,493,159,350,380,536,134,323,325]}
}
import {names,roster,lineup,type Player,type Match} from './league'
export {lineup,type Match} from './league'
export function strokesOn(rank:number[],r:number,count:number){
 return Math.floor(count/9)+Number(rank.filter(other=>other<r).length<count%9)
}
export function allocation(rank:number[],offset:number,left:Player,right:Player){
 const count=Math.abs(left.hcp-right.hcp)
 const recipient=left.hcp>right.hcp?left:right
 const holes=rank.map((r,i)=>({hole:offset+i+1,n:strokesOn(rank,r,count)})).filter(h=>h.n)
 return count?recipient.name+' gets '+count+(count===1?' stroke':' strokes')+' · '+(holes.length===1?'Hole ':'Holes ')+holes.map(h=>h.hole+(h.n>1?' (×'+h.n+')':'')).join(', '):'Even match · No strokes'
}
export function Teams({w,mode}:{w:number,mode:number}){
 const [dir,set]=React.useState<any>()
 React.useEffect(()=>{fetch('/api/directory/'+(w+1)).then(r=>r.json()).then(set)},[w])
 if(!dir)return <p>Loading rosters…</p>
 return <><p>Week {w+1} · 12 teams · 60 sample golfers</p><div className="rosters">{names.map((_,i)=><article key={i}><h2>Team {i+1}</h2>
 {roster(i+1,w,mode).map(p=><div key={p.name}><b>{p.flight}</b><span>{p.name}{dir.leaders[p.name]?' · '+dir.leaders[p.name]:''}{dir.pool.some(x=>x.name===p.name)?' · Off':''}</span> HCP {p.hcp}</div>)}</article>)}</div></>
}
export function Matchup({m,w,date,mode}:{m:Match,w:number,date:string,mode:number}){
 const {game,offline}=useGame(w,m)
 if(!m)return <p>Choose a matchup from the <a href="/schedule">schedule</a>.</p>
 const card=cards[m.course], offset=m.nine==='Front'?0:9
 const nine=(arr:number[])=>arr.slice(offset,offset+9)
 const ranks=nine(card.rank)
 if(!game)return <p>{offline?"Reconnecting…":"Loading lineup…"}</p>
 const groups=playing(m,w,game)
 const base=game.groups
 const teams=[m.a,m.b]
 return <div className="matchday">
 <div className="matchhead"><div><b>White Tee League · Week {w+1} · {date}, 2027</b>
 <h2>Team {m.a} vs Team {m.b}</h2>
 {m.course} · {m.nine} nine · White tees · Par {nine(card.par).reduce((n,x)=>n+x)}</div>
  {mode!==3&&<a className="primary screenOnly" href={'/scores?week='+(w+1)+'&match='+m.a}>Enter scores &amp; subs</a>}
 <button className="primary" onClick={()=>window.print()}><Printer/> Print score sheet</button></div>
 {mode===3&&<div role="alert">Canceled due to weather</div>}
 <p className="screenOnly"><a href={"/substitutes/request?week="+(w+1)+"&team="+m.a}>Request a substitute →</a></p>
 <div className="duels">{groups.map(({left,right,time},i)=><article key={i}>
 <small>Match {i+1} · {time}</small>
 <div className="sides">{[left,right].map((p,j)=><div key={p.name}><small>Team {teams[j]} · Flight {p.flight}</small><b>{p.name}{game.pairs[i].subs[j]?" (sub)":""}</b>HCP {p.hcp} <small>({p.full.toFixed(2)})</small></div>)}</div>
 <strong>{allocation(ranks,offset,left,right)}</strong></article>)}</div>
 <div className="screenOnly"><h3>Off this week</h3>{teams.map(n=><p key={n}>Team {n} · {game.pool.find(p=>p.team===n)?.name}</p>)}</div>
 <div className="holegrid">{[ ['Hole',...ranks.map((_,i)=>offset+i+1)],['Par',...nine(card.par)],['HCP',...ranks],['Yards',...nine(card.yards)] ].flatMap(row=>row.map((x,i)=><span key={row[0]+'-'+i}>{x}</span>))}</div>
 <p className="screenOnly">Players are paired by handicap. Strokes go to the higher playing handicap, starting at the lowest hole HCP on this nine. <a href={card.source}>View scorecard ↗</a></p>
 <small>Sample lineups · {offset?'Holes 10–18':'Holes 1–9'} · {m.course==='Door Creek'?'Provisional Door Creek rankings — verify with club':'The Bridges club scorecard, 2016'}</small>
 <div className="paper">{teams.map(n=>{
 const side=n===m.a?'left':'right'
 const list=roster(n,w,0).map(p=>{
 const idx=base.findIndex(g=>g[side].name===p.name)
 return idx<0?{...p,off:true}:!game.pairs[idx].subs[n===m.a?0:1]?{...p,off:false}:{...groups[idx][side],off:false,captain:p.captain,flight:'Sub'}
 })
 return <article key={n}><h3>Team {n} · Captain {roster(n,w,0).find(p=>game.leaders[p.name]==='Captain')?.name||'Unassigned'}</h3>
 <table><thead><tr>{['Golfer','Gross','HCP','Net','Hole pts','Match pts','Full HCP'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.map(p=><tr key={p.name}><td>{p.flight} · {p.name}{p.off?' (off)':''}</td><td/><td>{p.hcp}</td><td/><td/><td/><td>{p.full.toFixed(2)}</td></tr>)}
 <tr><td>Substitute</td><td/><td/><td/><td/><td/><td/></tr>
 <tr><td colSpan={4}>Subtotals</td><td/><td/><td/></tr></tbody></table>
 <b>Team total ______________</b></article>
 })}</div>
 </div>
}




