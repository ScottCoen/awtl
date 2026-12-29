import {teamName} from './league'
import React from 'react'
import type {Me} from './Account'
import {weeks,roster,league} from './league'
import {playing,type Game} from './Shared'
import {CalendarDays,MapPin,Clock3,ChevronRight} from 'lucide-react'

export function Dashboard({me,w}:{me?:Me|null,w:number}){
 const [data,set]=React.useState<{games:Record<number,Game>,board:any[]}>()
 const [failure,fail]=React.useState(false)
 React.useEffect(()=>{
 if(!me?.team)return
 async function load(){
 try{const r=await fetch('/api/week/'+(w+1));if(!r.ok)throw Error();set(await r.json());fail(false)}catch{fail(true)}
 }
 load()
 const timer=setInterval(()=>{if(!document.hidden)load()},10000)
 return ()=>clearInterval(timer)
 },[me,w])
 if(me===undefined)return <p>Loading dashboard…</p>
 if(!me)return <section className="match"><div className="course"><h2>White Tee League</h2><p>American Family · {league.title}</p></div><div className="details"><a href="/login" className="primary">Sign in</a><a className="crumb" href="/register">Create an account</a> · <a href="/schedule">View schedule</a></div></section>
 const {team,golfer,role}=me
 const welcome=<><div className="welcome"><h1>Hello, {golfer?.split(' ')[0]||me.username}</h1>
 <select className="dashboardWeek" aria-label="Week" value={w} onChange={e=>location.assign('/?week='+(+e.target.value+1))}>{weeks.map((_,i)=><option key={i} value={i}>Week {i+1}</option>)}</select></div>
 <div className="memberLinks"><b>{role}{team?' · '+teamName(team):''}</b>{role!=='Member'&&<a href="/admin">{role==='Admin'?'Administration':'Manage team'}</a>}{(team||role==='Admin')&&<a href={'/lineups?team='+(team||1)}>Team lineups</a>}<a href="/account">My account</a></div></>
 if(!team||!golfer)return <>{welcome}<section><h2>Golfer link pending</h2><p>{role==='Admin'?'Open Administration and link your username to a golfer.':'Your account is ready. A league administrator can link '+me.username+' to your roster spot.'}</p><a className="row" href="/schedule">League schedule →</a><a className="row" href="/results">Weekly results →</a></section></>
 if(!data)return <>{welcome}<p>{failure?'Reconnecting…':'Loading matchup…'}</p></>
 const {matches,date}=weeks[w]
 const own=matches.find(m=>[m.a,m.b].includes(team))!
 const m=matches.find(m=>data.games[m.a].pairs.some(p=>p.subs.includes(golfer)))||own
 const game=data.games[m.a]
 const pair=playing(m,w,game).find(p=>[p.left.name,p.right.name].includes(golfer))
 const rival=pair?.left.name===golfer?pair.right:pair?.left
 const player=roster(team,w,0).find(p=>p.name===golfer)!
 const diff=(rival?.hcp||0)-player.hcp
 const query='?week='+(w+1)
 const key=query+'&match='+m.a
 const place=league.standings.find(r=>r.team===team)
 const rank=league.standings.findIndex(r=>r.points===place.points&&r.head===place.head&&r.bonus===place.bonus)+1
 const covered=!pair&&game.groups.some(p=>[p.left.name,p.right.name].includes(golfer))
 const assigned=!weeks[w].final&&!weeks[w].cancelled&&(pair||game.rights.manage.some(Boolean))
 const pending=data.board.some(r=>r.status==='Open'&&r.matchup===m.a&&game.groups[r.pair][r.side?'right':'left'].name===golfer)
 return <>{welcome}
 <div className="grid"><section className="match">
 <div className="course matchBanner"><h2>{weeks[w].cancelled?'Canceled':weeks[w].final?'Completed match':m!==own?'Substitute round':pair?'My next match':covered?'Covered by a sub':'My week off'}</h2>
 <span><MapPin/>{m.course}</span><span><CalendarDays/>{weeks[w].day}, {date}</span><span><Clock3/>{m.nine} nine · {pair?.time||'Team starts '+m.first}</span></div>
 <div className="details"><h2><a href={'/matchup'+key}>{teamName(m.a)} vs {teamName(m.b)} ›</a></h2>
 {rival&&<><div>{rival.name} · Flight {rival.flight} · HCP {rival.hcp}{rival.forward?' · Forward tees':''}<br/>You · Flight {player.flight} · HCP {player.hcp}{player.forward?' · Forward tees':''}</div><strong>{diff?(diff>0?'You give ':'You receive ')+Math.abs(diff)+(Math.abs(diff)===1?' stroke':' strokes'):'Even match'}</strong></>}
 <a className="primary" href={weeks[w].final?'/results'+query:assigned?'/scores'+key:'/substitutes'+query}>{weeks[w].final?'View results':assigned?'Enter scores':'Substitute board'}</a>
 {assigned&&pair&&m===own&&<a className="crumb" href={pending?'/substitutes'+query:'/substitutes/request'+query+'&team='+team}>{pending?'Sub requested · View board':'Request a substitute'}</a>}</div></section>
 <aside><div className="stats"><a href="/handicap">My handicap<b>{player.full.toFixed(2)}</b></a>
 <a href="/standings">Team rank<b>{place.tie?'T':''}{rank}{['th','st','nd','rd'][rank]||'th'}</b></a></div>
 <section><h2>League links</h2><a className="row" href="/stats">League stats<ChevronRight/></a><a className="row" href={'/results'+query}>Weekly results<ChevronRight/></a><a className="row" href={'/substitutes'+query}>Sub requests · {data.board.filter(r=>r.status==='Open').length} open<ChevronRight/></a><a className="row" href="/news/opening-night">Announcements<ChevronRight/></a></section></aside></div>
 {w+1<weeks.length&&<section className="upcoming"><h2>Upcoming team matches</h2>{weeks.slice(w+1).map(({matches,date},i)=>{
 const m=matches.find(x=>[x.a,x.b].includes(team))!
 return <a className="row" href={'/matchup?week='+(w+i+2)+'&match='+m.a} key={date}>{date} · {m.course} · vs {teamName(m.a===team?m.b:m.a)}<ChevronRight/></a>
 })}</section>}
 <footer>{league.title}</footer></>
}
