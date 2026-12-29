import {teamName} from './league'
import React from 'react'
import {useGame,playing} from './Shared'
import {Printer} from 'lucide-react'
import './match.css'

import {cards,league} from './league'
export {cards} from './league'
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
 return <><p>Week {w+1} · {names.length} teams · {names.length*5} golfers</p><div className="rosters">{names.map((_,i)=><article key={i}><h2><a href={'/lineups?team='+(i+1)}>{teamName(i+1)} · Lineups →</a></h2>
 {roster(i+1,w,mode).map(p=><div key={p.name}><b>{p.flight}</b><span><a href={'/stats/golfers?player='+encodeURIComponent(p.name)}>{p.name}</a>{dir.leaders[p.name]?' · '+dir.leaders[p.name]:''}{p.forward?' · Forward tees':''}{dir.pool.some(x=>x.name===p.name)?' · Off':''}</span> HCP {p.hcp}</div>)}</article>)}</div></>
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
 <div className="matchhead"><div><b>White Tee League · Week {w+1} · {date}, {league.year}</b>
 <h2>{teamName(m.a)} vs {teamName(m.b)}</h2>
 {m.course} · {m.nine} nine · Par {nine(card.par).reduce((n,x)=>n+x)}</div>
  {league.weeks[w].final?<a className="screenOnly" href={'/results?week='+(w+1)}>Official results →</a>:mode!==3&&<a className="primary screenOnly" href={'/scores?week='+(w+1)+'&match='+m.a}>Enter scores &amp; subs</a>}
 <button className="primary" onClick={()=>window.print()}><Printer/> Print score sheet</button></div>
 {mode===3&&<div role="alert">Canceled due to weather</div>}
 {!league.weeks[w].final&&mode!==3&&<p className="screenOnly"><a href={"/substitutes/request?week="+(w+1)+"&team="+m.a}>Request a substitute →</a></p>}
 <p className="screenOnly">Each team’s four active golfers are paired from lowest to highest full handicap. Flights can differ. Subs keep the original slot.</p>
 <div className="duels">{groups.map(({left,right,time},i)=><article key={i}>
 <small>Match {i+1} · {time} · Flight {left.flight} vs Flight {right.flight}</small>
 <div className="sides">{[left,right].map((p,j)=><div key={p.name}><small>{teamName(teams[j])} · Flight {p.flight}</small><b><a href={'/stats/golfers?player='+encodeURIComponent(p.name)}>{p.name}</a>{game.pairs[i].subs[j]?" (sub)":""}</b>HCP {p.hcp} <small>({p.full.toFixed(2)})</small><div className={p.forward?'teeForward':''}>{p.forward?'Forward tees':'White tees'}</div>{game.openings?.some(s=>s.pair===i&&s.side===j)&&<b>Sub needed</b>}</div>)}</div>
 <strong>{allocation(ranks,offset,left,right)}</strong></article>)}</div>
 <div className="screenOnly"><h3>Off this week</h3>{teams.map(n=><p key={n}><a href={'/lineups?team='+n}>{teamName(n)}</a> · {game.pool.find(p=>p.team===n)?.name}</p>)}</div>
 <div className="holegrid">{[ ['Hole',...ranks.map((_,i)=>offset+i+1)],['Par',...nine(card.par)],['HCP',...ranks],['White yd',...nine(card.yards)] ].flatMap(row=>row.map((x,i)=><span key={row[0]+'-'+i}>{x}</span>))}</div>
 <p className="screenOnly">Strokes go to the higher playing handicap, starting at the lowest hole HCP on this nine. {card.source&&<a href={card.source}>View scorecard ↗</a>}</p>
 <small>{league.title} · {offset?'Holes 10–18':'Holes 1–9'} · {m.course==='Door Creek'?'Provisional Door Creek rankings — verify with club':m.course==='The Bridges'?'The Bridges club scorecard, 2016':'White tees'}</small>
 <div className="paper">{teams.map(n=>{
 const side=n===m.a?'left':'right'
 const list=roster(n,w,0).map(p=>{
 const idx=base.findIndex(g=>g[side].name===p.name)
 return idx<0?{...p,off:true}:!game.pairs[idx].subs[n===m.a?0:1]?{...p,off:false}:{...groups[idx][side],off:false,captain:p.captain,flight:'Sub'}
 })
 return <article key={n}><h3>{teamName(n)} · Captain {roster(n,w,0).find(p=>game.leaders[p.name]==='Captain')?.name||'Unassigned'}</h3>
 <table><thead><tr>{['Golfer','Gross','HCP','Net','Hole pts','Match pts','Full HCP'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{list.map(p=><tr key={p.name}><td>{p.flight} · {p.name}{p.off?' (off)':p.forward?' · Fwd':''}</td><td/><td>{p.hcp}</td><td/><td/><td/><td>{p.full.toFixed(2)}</td></tr>)}
 <tr><td>Substitute</td><td/><td/><td/><td/><td/><td/></tr>
 <tr><td colSpan={4}>Subtotals</td><td/><td/><td/></tr></tbody></table>
 <b>Team total ______________</b></article>
 })}</div>
 </div>
}




