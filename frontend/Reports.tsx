import {teamName} from './league'
import React,{useState,useEffect} from 'react'
import {league} from './league'
import {Gate} from './Account'

function hcp(scores:number[]){
 const recent=scores.slice(-8).sort((a,b)=>a-b)
 if(recent.length<3)return null
 const valid=recent.length===8?recent.slice(1,-1):recent.slice(0,[0,0,0,2,3,4,4,5][recent.length])
 return ((valid.reduce((a,b)=>a+b)/valid.length-league.rules.base)*league.rules.percent/100).toFixed(2)
}
export function Standings({rows=league.standings,team=0,captains=league.captains}){
 return <div className="standings"><p>Official points through {rows[0]?.played||0} completed weeks. Equal totals use head-to-head points and then low-net match points.</p>
 <table><thead><tr><th>Rank</th><th>Team</th><th>Played</th><th>Points</th></tr></thead>
 <tbody>{rows.map((r,i)=><tr key={r.team} className={(r.team===team?'mine ':'')+(i===3?'cut':'')}><td>{r.tie?'T'+(rows.findIndex(x=>x.points===r.points&&x.head===r.head&&x.bonus===r.bonus)+1):i+1}</td><td>{teamName(r.team,captains)}{r.team===team?' · You':''}</td><td>{r.played}</td><td>{r.points}</td></tr>)}</tbody></table>
 <small>Top four qualify. Unresolved ties at the cutoff require a recorded coin flip.</small>
 <a className="row" href="/history">Championship and past seasons →</a></div>
}
export function Reports({simulator=false}){
 const [data,set]=useState<any>()
 const [name,pick]=useState('')
 const [idx,select]=useState(0)
 const [shot,simulate]=useState(45)
 const [error,note]=useState('')
 useEffect(()=>{fetch('/api/reports').then(async r=>{
 if(r.status===401)return set(null)
 if(!r.ok)throw Error()
 const d=await r.json()
 pick(d.me||d.rounds[0]?.name||league.teams[0][0].name)
 set(d)
 }).catch(()=>note('Could not load reports. Refresh to retry.'))},[])
 if(data===null)return <Gate/>
 if(!data)return <p>{error||'Loading history…'}</p>
 const entries=data.rounds.filter(r=>r.name===name)
 const scores=entries.map(r=>r.gross)
 const choices=[...new Set<string>([...league.teams.flat().map(p=>p.name),...data.rounds.map(r=>r.name)])].sort()
 const current=data.seasons[idx]
 const championship=current?.championship
 const projected=hcp([...scores,shot])
 const full=league.teams.flat().find(p=>p.name===name)?.full
 return <div className="report">
 <button className="screenOnly" onClick={()=>window.print()}>Print report</button>
 <label>Golfer<select value={name} onChange={e=>pick(e.target.value)}><option value="">Select a golfer</option>{choices.map(n=><option key={n}>{n}</option>)}</select></label>
 {name&&<>
 <h3>{name} · {scores.length} eligible rounds</h3>
 <a className="row" href={'/stats/golfers?source=official&season=all&player='+encodeURIComponent(name)}>View trends and counting scores →</a>
 <div className="metrics"><span>Handicap<b>{hcp(scores)??full??'—'}</b></span><span>Average<b>{scores.length?(scores.reduce((a,b)=>a+b)/scores.length).toFixed(1):'—'}</b></span><span>Best<b>{scores.length?Math.min(...scores):'—'}</b></span></div>
 {scores.length<3&&<p>Provisional · {3-scores.length} more eligible rounds to establish a handicap.</p>}
 {simulator?<><p>Latest eight · {scores.slice(-8).join(' · ')||'No scores yet'}</p>
 <label>What if I shoot <b>{shot}</b>?<input type="range" min="9" max="90" value={shot} onChange={e=>simulate(+e.target.value)}/></label>
 <h3>{projected?'Projected handicap '+projected:'Next round remains provisional'}</h3>
 {scores.length>=8&&<p>{scores.at(-8)} would drop out.</p>}
 <a href="/history">View score history →</a></>:<>
 <table><thead><tr><th>Date</th><th>Course</th><th>Gross</th><th>HCP after</th></tr></thead><tbody>
 {entries.map((r,i)=><tr key={i}><td>{r.date}</td><td>{r.course}</td><td>{r.gross}</td><td>{hcp(scores.slice(0,i+1))??'—'}</td></tr>).reverse()}</tbody></table>
 <small>Trend recalculated using the current season formula. Match reports preserve actual playing handicaps.</small></>}
 </>}
 {!simulator&&current&&<>
 <h3>Season archive</h3>
 <select aria-label="Season archive" value={idx} onChange={e=>select(+e.target.value)}>{data.seasons.map((s,i)=><option key={s.key} value={i}>{s.title}</option>)}</select>
 <Standings rows={current.standings} captains={current.captains}/>
 {championship&&<><h3>Champion · {teamName(championship.winner,current.captains)}</h3>
 {championship.teams.map(t=><p key={t.team}>{teamName(t.team,current.captains)} · {t.points} points · {t.net} net</p>)}
 {championship.flights.map((flight,i)=><details key={i}><summary>Flight {'ABCDE'[i]}</summary>{flight.map(p=><p key={p.name}>{p.name} · {teamName(p.team,current.captains)} · {p.gross} gross − {p.hcp} = {p.net} net · {p.points} pts</p>)}</details>)}</>}
 <details><summary>Season rosters</summary>{current.teams.map((t,i)=><p key={i}>{teamName(i+1,current.captains)} · {t.map(p=>p.name).join(', ')}</p>)}</details>
 {current.weeks.map(w=><details key={w.week}><summary>Week {w.week} · {w.date}{w.cancelled?' · Canceled':''}</summary>{w.games.map(g=><article key={g.a}><h3>{teamName(g.a,current.captains)} vs {teamName(g.b,current.captains)} · {g.course}</h3>{g.pairs.map((pair,i)=><p key={i}>{pair.map(p=>p.name+' · '+(p.gross??'—')+' gross · HCP '+p.hcp+' · '+p.points+' pts').join(' / ')}</p>)}</article>)}</details>)}
 </>}
 </div>
}
