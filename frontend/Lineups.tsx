import {teamName} from './league'
import React,{useEffect,useState} from 'react'
import {weeks,names,cards,Player} from './league'
import {send} from './Shared'
import {allocation} from './Matchup'
import './lineups.css'

function PlayerInfo({p,sub,open}:{p:Player,sub?:Player,open?:number}){
 const actual=sub||p
 return <div className="planPlayer"><b>{actual.name}</b>
 <span>Flight {actual.flight} · HCP {actual.hcp} <small>({actual.full.toFixed(2)})</small></span>
 {actual.forward&&<strong className="teeForward">Forward tees</strong>}
 {sub&&<small>Sub for {p.name}</small>}
 {open&&<strong className="needSub">Sub needed</strong>}</div>
}
export function Lineups({me}){
 const params=new URLSearchParams(location.search)
 const input=Number(params.get('team'))
 const team=names[input-1]?input:me?.team||1
 const [data,set]=useState<any>()
 const [changes,stage]=useState<Record<number,string>>({})
 const [msg,note]=useState('')
 const [busy,wait]=useState(false)
 const [compact,setCompact]=useState(false)
 const [expanded,show]=useState<Record<number,boolean>>({})
 const dirty=Object.keys(changes).length
 async function load(){
   const r=await fetch('/api/lineups/'+team,{cache:'no-store'})
   if(!r.ok)throw Error('Unable to load lineups. Refresh and sign in again.')
   set(await r.json())
 }
 useEffect(()=>{if(me)load().catch(e=>note(e.message))},[team,me])
 useEffect(()=>{
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
  if(dirty)window.addEventListener('beforeunload',guard)
  return ()=>window.removeEventListener('beforeunload',guard)
 },[dirty])
 async function save(path,body,success){
  wait(true);note('')
  try{
   await send(path,body,'PUT')
   if(path.startsWith('/api/lineups'))stage({})
   await load()
   note(success)
  }catch(e){note((e as Error).message)}finally{wait(false)}
 }
 if(!data)return <p>{msg||'Loading lineups…'}</p>
 const manage=data.manage,plans=data.plans
 const first=weeks.findIndex(w=>!w.final&&!w.cancelled)
 const active=i=>changes[i]??plans[i].off
 return <div className="planner">
 <div className="planTop"><label>View team<select disabled={busy} value={team} onChange={e=>location.assign('/lineups?team='+e.target.value)}>
 {names.map((_,i)=><option key={i} value={i+1}>{teamName(i+1)}{me?.team===i+1?' · My team':''}</option>)}</select></label>
 <a href="/schedule">Full schedule →</a></div>
 <h2>Weeks off · {teamName(team)}</h2>
 <div className="offTotals">{names[team-1].split('|').map((name,i)=><div key={name}><b>{'ABCDE'[i]} · {name}</b><span>{plans.filter((_,j)=>!weeks[j].cancelled&&active(j)===name).length} off</span></div>)}</div>
 <p>{manage?'Choose who sits out each week. Preview the new pairings, then save your changes. ':''}Players are paired by full handicap, lowest first. Flights can differ. A sub takes the original slot.</p>
 <button aria-pressed={compact} onClick={()=>{setCompact(!compact);show({})}}>{compact?'Return to matchup view':'Compact view · Plan weeks off'}</button>
 {manage&&<div className="planSave" data-saving={dirty>0}>
 {dirty>0&&<><button className="primary" disabled={busy} onClick={()=>save('/api/lineups/'+team,Object.entries(changes).map(([i,golfer])=>({week:Number(i)+1,previous:plans[i].off,golfer})),'Saved '+dirty+(dirty===1?' week.':' weeks.'))}>Save {dirty} {dirty===1?'week':'weeks'}</button>
 <button disabled={busy} onClick={()=>{stage({});note('')}}>Discard changes</button></>}
 {msg&&<b role="status">{msg}</b>}
 </div>}
 {plans.map((plan,i)=>{
 const m=plan.match,w=weeks[i],side=Number(m.b===team),other=1-side,opp=side?m.a:m.b
 const roster=plan.rosters[side],off=active(i),diagnostic=plan.reason
 const sort=(list,away)=>list.filter(p=>p.name!==away).sort((a,b)=>a.pairOrder-b.pairOrder)
 const own=sort(roster,off),rival=sort(plan.rosters[other],plan.opponentOff)
 const requests=plan.pairs.filter(x=>x.requests[side]).length
 const subs=plan.pairs.filter(x=>x.subs[side]).length
 const opened=expanded[i]??(!compact&&(i===first||!!requests))
 const offset=m.nine==='Front'?0:9
 const locked=w.final||w.cancelled
 const query='?week='+(i+1)
 return <article className="planWeek" key={i}>
 <div className="planHeading"><div><h3>Week {i+1} · {w.date}</h3><span>{m.course} · {m.nine} nine · vs {teamName(opp)}</span></div>
 <div>{changes[i]&&<b>Preview · Unsaved</b>}{!!requests&&<a className="needSub" href={'/substitutes'+query}>{requests} open sub {requests===1?'request':'requests'} →</a>}{!!subs&&<span>Covered by subs · {subs}</span>}</div></div>
 {!w.cancelled&&<div className="offPicker">
 {manage&&!diagnostic?<label>Off this week<select disabled={busy} aria-label={'Week '+(i+1)+' off'} value={off} onChange={e=>{
 const next={...changes}
 if(e.target.value===plan.off)delete next[i];else next[i]=e.target.value
 stage(next);if(!compact)show({...expanded,[i]:true});note('')
 }}>{roster.map(p=><option key={p.name} value={p.name}>{p.flight} · {p.name}</option>)}</select></label>:<b>Off · {off}</b>}
 <button aria-expanded={opened} onClick={()=>show({...expanded,[i]:!opened})}>{opened?'Hide pairings ▴':'Show pairings ▾'}</button></div>}
 {diagnostic&&<small>{locked?diagnostic:'Rotation locked · '+diagnostic}</small>}
 {opened&&!w.cancelled&&<>
 <p>{teamName(opp)} off · {plan.opponentOff}</p>
 {own.map((p,j)=>{
 const state=plan.pairs[j],a=state.subs[side],b=state.subs[other],them=rival[j]
 const canAsk=!locked&&!a&&!state.started&&!state.requests[side]&&(manage||me?.golfer===p.name)
 return <div key={j} className="planDuel">
 <div className="planTime">{j<2?m.first:m.second} · Flight {(a||p).flight} vs Flight {(b||them).flight}</div>
 <div className="planPair"><PlayerInfo p={p} sub={a} open={state.requests[side]}/><span>vs</span><PlayerInfo p={them} sub={b} open={state.requests[other]}/></div>
 <small>{allocation(cards[m.course].rank.slice(offset,offset+9),offset,a||p,b||them)}</small>
 {canAsk&&!dirty&&<a href={'/substitutes/request'+query+'&team='+team+'&player='+encodeURIComponent(p.name)}>Request sub for {p.name} →</a>}
 {state.requests[side]&&<a href={'/substitutes'+query}>View open request →</a>}
 </div>
 })}
 {dirty?<p>Save or discard changes before requesting a sub.</p>:<a className="row" href={'/matchup'+query+'&match='+m.a}>View matchup &amp; print →</a>}
 </>}
 </article>
 })}
 {manage&&<details className="teeSettings"><summary>Forward tee choices</summary>
 <p>An admin confirms eligibility for golfers over 60 under Manage → Golfers. Choices apply to unfinalized matches, including sub rounds.</p>
 {data.eligible.map(p=><label key={p.name}>{p.name}<select value={p.forward?'forward':'white'} disabled={busy||!!dirty} onChange={e=>save('/api/tees',{golfer:p.name,forward:e.target.value==='forward'},'Tee choice saved.')}>
 <option value="white">White tees</option><option value="forward">Forward tees</option></select></label>)}
 {!data.eligible.length&&<p>No eligible golfers marked on this team.</p>}
 {msg&&<small>{msg}</small>}</details>}
 </div>
}
