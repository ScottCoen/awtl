import {teamName} from './league'
import React,{useEffect,useState} from 'react'
import {ResponsiveContainer,LineChart,Line,BarChart,Bar,Tooltip,CartesianGrid,XAxis,YAxis,Legend} from 'recharts'
import {Activity,Flag,Target,Trophy,TrendingDown,Printer,ArrowUpRight} from 'lucide-react'
import {league} from './league'
import './insights.css'

const q=new URLSearchParams(location.search)
const page=location.pathname.split('/')[2]||''
const tabs={'':'Overview',recent:'Last 8 scores',golfers:'Golfers',leaders:'Leaderboards',courses:'Courses',compare:'Compare'}
const selected=q.get('player')
const sample=league.key==='preview-2027'&&(q.get('source')==='sample'||(!q.has('source')&&!league.weeks.some(w=>w.final)))
const url=(to='',options={})=>{
 const params=new URLSearchParams({source:sample?'sample':'official'})
 if(q.has('season'))params.set('season',q.get('season')!)
 for(const [key,v] of Object.entries(options))if(v)params.set(key,String(v))
 return '/stats'+(to?'/'+to:'')+'?'+params
}
const profile=name=>url('golfers',{player:name})
const round=r=>url('round',{date:r.date,record:r.season,player:r.name})
const sum=values=>values.reduce((a,b)=>a+b,0)
const avg=arr=>arr.length?sum(arr)/arr.length:null
const fmt=(x,n=1)=>x==null?'—':Number(x.toFixed(n)).toString()
const signed=x=>x==null?'—':(x>0?'+':'')+fmt(x,2)
const unique=a=>[...new Set<string>(a)].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
const label=r=>r.date+' · '+r.course+' '+(r.nine||'')+' · '+r.gross+' gross'+(r.opponent?' vs '+r.opponent:'')
const values=(rows,key)=>rows.flatMap(r=>r[key]==null?[]:[r[key]])
const details=r=>r.holes?.length===9&&r.par?.length===9
function holes(rows){
 return rows.filter(details).flatMap(r=>r.holes.map((v,i)=>({n:i+(r.nine==='Back'?10:1),rank:r.rank[i],par:r.par[i],strokes:v==='P'?10:+v,diff:(v==='P'?10:+v)-r.par[i],r})))
}
function summary(rows){
 const cards=rows.filter(details).length,h=holes(rows)
 const gross=values(rows,'gross'),net=values(rows,'net'),pts=values(rows,'points')
 const wins=pts.filter(x=>x>10).length,losses=pts.filter(x=>x<10).length
 const last=rows.at(-1)
 const start=rows[0]?.full??rows.find(r=>r.after!=null)?.after
 const end=last?.after??last?.full
 const delta=start==null||end==null?null:end-start
 const count=d=>cards?h.filter(x=>x.diff===d).length:null
 const mean=avg(gross)
 return {rows,n:rows.length,cards,mean,net:avg(net),netCount:net.length,best:gross.length?Math.min(...gross):null,
  birdies:count(-1),pars:count(0),eagles:count(-2),bogeys:count(1),doubles:cards?h.filter(x=>x.diff>=2).length:null,
  par3Cards:rows.filter(r=>details(r)&&r.par.includes(3)).length,par5Cards:rows.filter(r=>details(r)&&r.par.includes(5)).length,
  par3:avg(h.filter(x=>x.par===3).map(x=>x.strokes)),par5:avg(h.filter(x=>x.par===5).map(x=>x.strokes)),
  rate:cards?count(-1)/cards:null,delta,start,end,points:pts.length?sum(pts):null,wins,losses,
  matches:pts.length,record:pts.length?[wins,losses,pts.length-wins-losses].join('–'):'—',win:pts.length?100*wins/pts.length:null,
  subs:rows.filter(r=>r.sub).length,spread:mean==null?null:Math.sqrt(avg(gross.map(x=>(x-mean)**2))!)}
}
const colors=['#1061b4','#08826e','#bd3b53']
function Chart({data,series,bars=false,click=undefined}:any){
 const Graph=bars?BarChart:LineChart
 return data.length?<div className="graph" style={{cursor:click?'pointer':'default'}}>
 <ResponsiveContainer width="100%" height={245}>
 <Graph data={data} margin={{top:12,right:18,bottom:0,left:0}} onClick={e=>{if(click&&e?.activeTooltipIndex!=null)click(data[Number(e.activeTooltipIndex)])}}>
 <CartesianGrid stroke="#dce6ef" vertical={false}/>
 <XAxis dataKey="label" fontSize={12} stroke="#546b85" axisLine={false} tickLine={false} tickMargin={9} minTickGap={16}/>
 <YAxis fontSize={12} width={42} tickLine={false} axisLine={false} domain={bars?[0,'auto']:['auto','auto']} tickFormatter={x=>fmt(x,1)}/>
 <Tooltip formatter={v=>fmt(Number(v),2)} labelFormatter={(v,p)=>p[0]?.payload.date||v} contentStyle={{borderRadius:10,fontSize:14}}/>
 <Legend wrapperStyle={{fontSize:14,paddingTop:10}}/>
 {series.map(([key,name],i)=>bars?<Bar key={key} dataKey={key} name={name} fill={colors[i]} radius={[5,5,0,0]} isAnimationActive={false}/>:<Line key={key} type="linear" dataKey={key} name={name} stroke={colors[i]} strokeWidth={3} dot={{r:3,fill:'white',strokeWidth:2}} activeDot={{r:6}} connectNulls isAnimationActive={false}/>)}
 </Graph></ResponsiveContainer></div>:<p>No eligible rounds in this selection.</p>
}
function Pick({label,value,options,onChange}:any){
 return <label>{label}<select value={value} onChange={e=>onChange(e.target.value)}>
 {Object.entries(options).map(([key,text])=><option key={key} value={key}>{String(text)}</option>)}</select></label>
}
const choices=a=>Object.fromEntries(a.map(x=>[x,x]))
function Metrics({items}){
 return <div className="tiles">{items.map(([title,v,note,Icon],i)=><section key={title}><div><Icon size={19}/>{title}</div><strong>{v??'—'}</strong><small>{note}</small></section>)}</div>
}
function Scores({recent}){
 const indices=recent.at(-1)?.counting||[]
 return <div className="scoreTiles">{recent.map((r,i)=>{
 const counted=indices.includes(i)
 const why=recent.length<3?'Provisional':counted?'Counts':recent.length===8&&i===recent.findIndex(x=>x.gross===Math.min(...recent.map(x=>x.gross)))?'Low excluded':'High excluded'
 const description=label(r)+' · '+why+(recent.length===8&&i===0?' · Drops out after the next eligible round':'')
 return <a key={r.id} href={round(r)} className={counted?'counts':''} title={description} aria-label={description}>{r.gross}<small>{counted?'✓':recent.length<3?'P':'×'}</small></a>
 })}{recent.length===8&&<small className="dropNote"><span aria-hidden="true">↑</span> Drops out next</small>}</div>
}
function Breakdown({p,formula}){
 const used=p.recent.filter((_,i)=>p.recent.at(-1)?.counting.includes(i))
 const mean=avg(used.map(r=>r.gross))
 return <section><h2>Handicap calculation</h2><p>Latest eight eligible scores · oldest first</p><Scores recent={p.recent}/>
 <p>{mean==null?'Provisional · '+(3-p.recent.length)+' more rounds needed.':used.length+' scores count · ('+fmt(mean,4)+' − '+formula.base+') × '+formula.percent+'% = '+fmt(p.end,2)+' · Playing '+Math.sign(p.end)*Math.round(Math.abs(p.end))}</p>
 <small>✓ Counts · × Excluded · With eight scores, the next eligible round replaces the oldest score. Select a score to see the card.</small>
 {p.recent.length>0&&<details><summary>Try another score</summary><Projection recent={p.recent} formula={formula}/></details>}</section>
}
function Projection({recent,formula}){
 const [v,set]=useState(recent.at(-1)?.gross??45)
 const a=[...recent.map(r=>r.gross),v].slice(-8).sort((a,b)=>a-b)
 const included=a.length===8?a.slice(1,-1):a.slice(0,[0,0,0,2,3,4,4,5][a.length])
 return <label>What if I shoot {v}?<input type="range" min="9" max="90" value={v} onChange={e=>set(+e.target.value)}/>
 <b>{included.length?'Projected handicap '+fmt((avg(included)!-formula.base)*formula.percent/100,2):'Still provisional'}</b></label>
}
const metrics={
 birdies:['Most birdies',-1],rate:['Birdies per nine',-1,'cards'],delta:['Handicap improvement',1,'n'],mean:['Lowest scoring average',1,'n'],net:['Lowest net average',1,'netCount'],best:['Lowest round',1],spread:['Most consistent · scoring deviation',1,'n'],points:['Most points',-1],win:['Win percentage',-1,'matches'],pars:['Most pars',-1],eagles:['Most eagles',-1],par3:['Par 3 average',1,'par3Cards'],par5:['Par 5 average',1,'par5Cards'],n:['Most rounds',-1],subs:['Sub appearances',-1]
}
function rank(players,key){
 const [,direction,min]=metrics[key]
 return players.filter(p=>p[key]!=null&&(!min||p[min]>=3)).sort((a,b)=>direction*(a[key]-b[key])||a.name.localeCompare(b.name))
}
function Ranking({players,metric,short=false}){
 const ranked=rank(players,metric)
 return <>{!ranked.length&&<p>No qualifying results yet.</p>}
 {ranked.slice(0,short?5:undefined).map(p=>{
 const place=ranked.findIndex(x=>x[metric]===p[metric])+1
 return <a key={p.name} className="rankLine" href={profile(p.name)}><span data-rank={place}>{place}</span><div>{p.name}<small>{p.n} rounds · {p.cards} cards {p.flight?' · Flight '+p.flight:''}</small></div>
 <strong>{metric==='delta'?signed(p.delta):fmt(p[metric],2)}{metric==='win'?'%':''}</strong></a>
 })}</>
}

function Overview({players,rows}){
 const [mode,set]=useState('scores')
 const [day,focus]=useState('')
 const s=summary(rows)
 const dates=unique(rows.map(r=>r.date))
 const weekly=dates.map(date=>{
 const group=rows.filter(r=>r.date===date)
 return {date,label:date.slice(5).replace('-','/'),...summary(group),hcp:avg(values(group,'after'))}
 })
 const best=rows.find(r=>r.gross===s.best)
 const distribution=[-100,5,10,15,20,25].map((v,i)=>({label:['<5','5–9','10–14','15–19','20–24','25+'][i],count:players.filter(p=>p.end!=null&&p.end>=v&&p.end<(i===5?Infinity:i===0?5:v+5)).length}))
 return <>
 <Metrics items={[[ 'Rounds',s.n,dates.length+' dates · '+players.filter(p=>p.n).length+' golfers',Flag],['Scoring average',fmt(s.mean),fmt(s.net)+' average net',Target],['Birdies',s.birdies,s.cards+' detailed cards',Trophy],['Avg. handicap',fmt(avg(values(players,'end')),2),'Through last round',Activity]]}/>
 <div className="statGrid">
 <section><div className="toolbar"><h2>League trends</h2><select aria-label="Trend" value={mode} onChange={e=>set(e.target.value)}><option value="scores">Scoring</option><option value="hcp">Handicap</option><option value="birds">Birdies</option></select></div>
 <Chart data={weekly} click={r=>focus(r.date)} bars={mode==='birds'} series={mode==='scores'?[['mean','Gross'],['net','Net']]:mode==='hcp'?[['hcp','Average after play']]:[['birdies','Birdies']]}/>
 <small>Select a date on the chart for round details. {mode==='hcp'?'Established handicaps of golfers who played each date.':'Nine-hole rounds grouped by play date.'}</small></section>
 <section><h2>Handicap distribution</h2><Chart data={distribution} bars series={[['count','Golfers']]}/><small>Includes approved provisional handicaps.</small></section></div>
 {day&&<section><div className="toolbar"><h2>Rounds · {day}</h2><button onClick={()=>focus('')}>Close details</button></div>
 <div className="scrollStats"><table><thead><tr>{['Player','Course','Gross','Net','Birdies','Handicap after'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {rows.filter(r=>r.date===day).sort((a,b)=>a.gross-b.gross).map(r=><tr key={r.id}><td><a href={round(r)}>{r.name} ↗</a></td><td>{r.course} {r.nine}</td><td>{r.gross}</td><td>{r.net??'—'}</td><td>{summary([r]).birdies??'—'}</td><td>{fmt(r.after,2)}</td></tr>)}</tbody></table></div></section>}
 {best&&<a className="bestRound" href={round(best)}><Trophy/><div><small>LOW ROUND · {best.date}</small><b>{best.name} · {best.course} {best.nine}</b></div><strong>{best.gross}</strong><ArrowUpRight/></a>}
 <div className="thirds">{['birdies','delta','points'].map(key=><section key={key}><h2>{metrics[key][0]}</h2><Ranking players={players} metric={key} short/><a className="deep" href={url('leaders',{metric:key})}>Full leaderboard →</a></section>)}</div>
 </>
}
function Player({p,formula}){
 const [metric,set]=useState('handicap')
 const [limit,range]=useState(false)
 const series={handicap:[['after','Handicap after round']],scores:[['gross','Gross'],['net','Net'],['moving','Last 3 average']],points:[['points','Match points']],birds:[['birds','Birdies']]}
 const data=p.rows.map((r,i)=>({...r,label:r.date.slice(5).replace('-','/'),moving:avg(p.rows.slice(Math.max(i-2,0),i+1).map(x=>x.gross)),birds:details(r)?holes([r]).filter(h=>h.diff===-1).length:null}))
 const h=holes(p.rows)
 return <>
 <Metrics items={[[ 'Handicap',fmt(p.end,2),signed(p.delta)+' change',TrendingDown],['Gross average',fmt(p.mean),p.n+' rounds · Best '+(p.best??'—'),Target],['Birdies',p.birdies,p.cards+' of '+p.n+' cards',Flag],['Win · Loss · Tie',p.record,(p.points??'—')+' match points',Trophy]]}/>
 <div className="statGrid"><section><div className="toolbar"><h2>Performance</h2>
 <select aria-label="Player trend" value={metric} onChange={e=>set(e.target.value)}>{Object.entries({handicap:'Handicap',scores:'Scoring',points:'Match play',birds:'Birdies'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <button onClick={()=>range(!limit)} aria-pressed={limit}>{limit?'Show all':'Last 8'}</button></div>
 <Chart data={limit?data.slice(-8):data} series={series[metric]} bars={metric==='birds'||metric==='points'} click={r=>location.assign(round(r))}/>
 <small>Select a point to open the round.</small></section>
 <Breakdown p={p} formula={formula}/></div>
 <div className="statGrid"><section><h2>Scoring breakdown</h2>
 <Chart data={h.length?[['Eagle+',h.filter(x=>x.diff<=-2).length],['Birdie',p.birdies],['Par',p.pars],['Bogey',p.bogeys],['Double+',p.doubles]].map(([label,count])=>({label,count})):[]} bars series={[['count','Holes']]}/>
 <small>{h.length} holes from completed scorecards</small></section>
 <section><h2>By course</h2>{unique(p.rows.map(r=>r.course+' '+(r.nine||''))).map(k=>{
 const group=p.rows.filter(r=>r.course+' '+(r.nine||'')===k)
 return <div key={k} className="statRow"><div>{k}<small>{group.length} rounds</small></div><strong>{fmt(avg(values(group,'gross')))} avg</strong></div>
 })}<a className="deep" href={url('courses',{player:p.name})}>Explore hole performance →</a></section></div>
 <section><div className="toolbar"><h2>Round history</h2><a className="deep" href={url('compare',{player:p.name})}>Compare golfers →</a></div>
 <div className="scrollStats"><table><thead><tr>{['Date','Course','Opponent','Gross','Playing HCP','Net','Points','HCP after'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{[...p.rows].reverse().map(r=><tr key={r.id}><td><a href={round(r)}>{r.date} ↗</a></td><td>{r.course} {r.nine}{r.sub?' · Sub for '+r.team:''}</td><td>{r.opponent||'—'}</td><td>{r.gross}</td><td>{r.hcp??'—'}</td><td>{r.net??'—'}</td><td>{r.points??'—'}</td><td>{fmt(r.after,2)}</td></tr>)}</tbody></table></div></section></>
}
function Card({r}){
 if(!r)return <section>Round unavailable.</section>
 const scores=holes([r])
 return <section><a href={profile(r.name)}>← {r.name}</a><h2>{r.date} · {r.course} {r.nine}</h2>
 <p>{r.team||''} {r.sub?' · Substitute':''} {r.opponent&&<> · vs <a href={profile(r.opponent)}>{r.opponent}</a></>}</p>
 <p>Gross <b>{r.gross}</b> · Playing handicap <b>{r.hcp??'—'}</b> · Net <b>{r.net??'—'}</b> · Points <b>{r.points??'—'}</b></p>
 {scores.length?<div className="scrollStats"><table><tbody>{[['Hole','n'],['Par','par'],['Strokes','strokes'],['To par','diff']].map(([title,key])=><tr key={key}><th>{title}</th>{scores.map((h,i)=><td className={key==='diff'?(h.diff<0?'under':h.diff>0?'over':''):''} key={i}>{key==='diff'?signed(h.diff):key==='strokes'&&r.holes[i]==='P'?'P':h[key]}</td>)}</tr>)}</tbody></table></div>:<p>Gross only · No hole statistics recorded.</p>}
 <p>Handicap after round · {fmt(r.after,2)}</p></section>
}
function Courses({rows,names}){
 const options=unique(rows.map(r=>r.course))
 const [course,set]=useState(options[0])
 const [name,pick]=useState(selected||'')
 const all=rows.filter(r=>r.course===course),cards=all.filter(details)
 const hs=holes(cards)
 const data=Array.from({length:18},(_,i)=>{
 const group=hs.filter(x=>x.n===i+1),personal=group.filter(h=>h.r.name===name)
 return {label:String(i+1),par:group[0]?.par,rank:group[0]?.rank,count:group.length,delta:avg(values(group,'diff')),own:avg(values(personal,'diff')),gross:avg(values(group,'strokes')),birds:group.filter(x=>x.diff===-1).length}
 })
 const hardest=[...data].filter(h=>h.count).sort((a,b)=>b.delta-a.delta)[0]
 return <><section><div className="toolbar"><h2>Hole difficulty</h2><Pick label="Course" value={course} options={choices(options)} onChange={set}/><Pick label="Compare golfer" value={name} options={{'':'League only',...choices(names)}} onChange={pick}/></div>
 <p>{cards.length} detailed cards of {all.length} rounds {hardest&&' · Hardest hole #'+hardest.label+' ('+signed(hardest.delta)+')'}</p>
 <Chart bars data={hs.length?data:[]} series={name?[['delta','League vs par'],['own',name]]:[['delta','League vs par']]}/>
 <div className="scrollStats"><table><thead><tr>{['Hole','Par','HCP index','Cards','Average','To par','Birdies',...(name?[name+' vs par']:[])].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {data.map(h=><tr key={h.label}><td>{h.label}</td><td>{h.par??'—'}</td><td>{h.rank??'—'}</td><td>{h.count}</td><td>{fmt(h.gross,2)}</td><td style={{background:h.count?'rgba(212,89,42,'+Math.min(.44,Math.max(0,h.delta)*.2)+')':''}}>{signed(h.delta)}</td><td>{h.count?h.birds:'—'}</td>{name&&<td>{signed(h.own)}</td>}</tr>)}</tbody></table></div></section></>
}

function Comparison({a,b}){
 if(!a||!b)return <section>Choose two golfers with eligible rounds.</section>
 const dates=unique([...a.rows,...b.rows].map(r=>r.date))
 const vs=summary(a.rows.filter(r=>r.opponent===b.name))
 return <section><h2>Handicap trends</h2>
 <Chart data={dates.map(date=>({date,label:date.slice(5),a:a.rows.find(r=>r.date===date)?.after,b:b.rows.find(r=>r.date===date)?.after}))} series={[['a',a.name],['b',b.name]]}/>
 <p>Head to head · {a.name} · {vs.record} (W–L–T)</p>
 <table><thead><tr><th>Stat</th>{[a,b].map(p=><th key={p.name}><a href={profile(p.name)}>{p.name}</a></th>)}</tr></thead><tbody>
 {Object.entries({n:'Rounds',end:'Handicap',mean:'Avg gross',net:'Avg net',best:'Best round',cards:'Detailed cards',birdies:'Birdies',pars:'Pars',points:'Match points',win:'Win %'}).map(([k,v])=><tr key={k}><td>{v}</td><td>{fmt(a[k],2)}</td><td>{fmt(b[k],2)}</td></tr>)}</tbody></table></section>
}
function Explorer({d,me}){
 const [team,setTeam]=useState(''),[flight,setFlight]=useState(''),[course,setCourse]=useState('')
 const [search,find]=useState(''),[sort,order]=useState('name')
 const [nine,setNine]=useState('')
 const [metric,choose]=useState(Object.hasOwn(metrics,q.get('metric')||'')?q.get('metric'):'birdies')
 const season=q.get('season')==='all'||Object.hasOwn(d.titles,q.get('season')||'')?q.get('season'):Object.keys(d.titles).at(-1)
 const career=season==='all'
 const display=(id,key)=>!id?'':!d.captains[key]&&!/^\d+$/.test(String(id))?String(id):teamName(id,d.captains[key]||{})
 const history=d.rows.map(r=>({...r,team:display(r.team,r.season)}))
 const rows=history.filter(r=>career||r.season===season)
 const roster=Object.fromEntries(Object.entries(d.rosters).filter(([key])=>career||key===season).flatMap(([key,players])=>Object.entries(players).map(([n,p])=>[n,{...p,team:display(p.team,key)}])))
 const names=unique([...Object.keys(roster),...rows.map(r=>r.name)])
 const player=[selected,me?.golfer,names.find(n=>rows.some(r=>r.name===n)),names[0]].find(n=>names.includes(n))
 const other=names.find(n=>n!==player&&n===q.get('other'))||names.find(n=>n!==player)
 const cutoff=d.cutoffs?.[season]||league.weeks[0].iso
 const filtered=page==='leaders'?rows.filter(r=>(!team||String(r.team)===team)&&(!flight||r.flight===flight)&&(!course||r.course===course)&&(!nine||r.nine===nine)):rows
 const people=names.map(name=>{
 const own=filtered.filter(r=>r.name===name)
 const last=own.at(-1)
 const recent=d.rows.filter(r=>r.name===name&&(last?r.id<=last.id:career||r.date<cutoff)).slice(-8)
 const info=roster[name]||{}
 const stats=summary(own)
 return {...stats,name,team:info.team||last?.team,flight:info.flight||last?.flight,recent,end:stats.end??recent.at(-1)?.after??info.start}
 })
 const p=people.find(x=>x.name===player)
 const list=people.filter(p=>(!team||String(p.team)===team)&&(!flight||flight===p.flight)&&p.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):(a[sort]??Infinity)-(b[sort]??Infinity))
 const jump=(opts)=>location.assign(url(page,opts))
 const filters=<><Pick label="Team" value={team} options={{'':'All teams',...Object.fromEntries(unique([...values(people,'team'),...values(rows,'team')].map(String)).map(x=>[x,x]))}} onChange={setTeam}/>
 <Pick label="Flight" value={flight} options={{'':'All flights',...choices(['A','B','C','D','E'])}} onChange={setFlight}/></>
 return <div className="insights">
 <div className="statTop"><div><small>WHITE TEE LEAGUE</small><h1>League stats</h1></div>
 <div className="toolbar">
 {league.key==='preview-2027'&&<Pick label="Data" value={sample?'sample':'official'} options={{sample:'Fictional seasons',official:'League records'}} onChange={source=>location.assign(url(page==='round'?'golfers':page,{source,player:selected}))}/>}
 <Pick label="Season" value={season} options={{...d.titles,all:'All time'}} onChange={season=>location.assign(url(page==='round'?'golfers':page,{season,player:selected,other,metric}))}/>
 <button aria-label="Print stats" onClick={()=>window.print()}><Printer size={20}/></button></div></div>
 <div className="statTabs">{Object.entries(tabs).map(([to,title])=><a key={to} aria-current={to===page?'page':undefined} href={url(to,{player:selected})}>{title}</a>)}</div>
 {sample&&<div className="sandbox">Sample data · Two fictional seasons. These results never affect league standings or handicaps.</div>}
 {!rows.length&&<section>No finalized rounds for this season. {league.key==='preview-2027'&&<a href={url('',{source:'sample',season:'2026'})}>Explore sample stats →</a>}</section>}
 {!page&&rows.length>0&&<Overview rows={rows} players={people}/>}
 {page==='recent'&&<section><h2>Last eight scores</h2><p>Scores run from oldest to newest, including prior seasons. Once there are eight, the next eligible round replaces the leftmost score.<br/> <b className="green">✓ Counts</b> · × Excluded · P Provisional</p>
 <div className="toolbar"><label>Search<input type="search" placeholder="Find golfer" value={search} onChange={e=>find(e.target.value)}/></label>{filters}
 <Pick label="Sort" value={sort} options={{name:'Name',end:'Handicap',mean:'Average',delta:'Improvement'}} onChange={order}/>
 <button onClick={()=>{
 const lines=[['Golfer','Team','Flight','HCP','Change','Oldest to newest (asterisk counts)'],...list.map(p=>[p.name,p.team,p.flight,p.end,p.delta,...p.recent.map((r,i)=>r.gross+(p.recent.at(-1).counting.includes(i)?'*':''))])]
 const blob=new Blob([lines.map(line=>line.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv'})
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='last-eight.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)
 }}>Export CSV</button></div>
 <div className="recentList"><div className="recentLine title"><b>Golfer</b><b>Handicap</b><b>Change</b><b>Eligible rounds →</b></div>
 {list.map(x=><div className="recentLine" key={x.name}><a href={profile(x.name)}>{x.name}<small>{x.team||''} {x.flight&&' · '+x.flight+' flight'}</small></a><b>{fmt(x.end,2)}<small>{x.end!=null?'Plays '+Math.sign(x.end)*Math.round(Math.abs(x.end)):''}</small></b><span className={x.delta<0?'green':''}>{signed(x.delta)}</span><Scores recent={x.recent}/></div>)}</div></section>}
 {['golfers','compare'].includes(page)&&p&&<section className="toolbar"><h2>{page==='compare'?'Compare golfers':p.name+(p.flight?' · Flight '+p.flight:'')}</h2>
 <Pick label="Golfer" value={player} options={choices(names)} onChange={player=>jump({player,other})}/>
 {page==='compare'&&<Pick label="Opponent" value={other} options={choices(names.filter(n=>n!==player))} onChange={other=>jump({player,other})}/>}</section>}
 {page==='golfers'&&p&&<Player p={p} formula={d.formulas[p.recent.at(-1)?.season]||league.rules}/>}
 {page==='compare'&&<Comparison a={p} b={people.find(x=>x.name===other)}/>}
 {page==='leaders'&&<section><h2>{metrics[metric][0]}</h2>
 <div className="toolbar"><Pick label="Statistic" value={metric} options={Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,v[0]]))} onChange={choose}/>{filters}<Pick label="Course" value={course} options={{'':'All courses',...choices(unique(rows.map(r=>r.course)))}} onChange={setCourse}/><Pick label="Nine" value={nine} options={{'':'Both nines',Front:'Front',Back:'Back'}} onChange={setNine}/></div>
 <p>Rates, averages and handicap improvement require three qualifying rounds. Negative handicap change means improvement. Sub points count for the team represented.</p>
 <Ranking players={people} metric={metric}/></section>}
 {page==='courses'&&rows.length>0&&<Courses rows={rows} names={names}/>}
 {page==='round'&&<Card r={history.find(r=>r.date===q.get('date')&&r.season===q.get('record')&&r.name===selected)}/>}
 <footer>Regular season only · Birdies and other hole stats use complete hole-by-hole scorecards. Imported rounds use the current formula.</footer>
 </div>
}
export function Stats({me}){
 const [d,set]=useState<any>(),[error,fail]=useState(false)
 useEffect(()=>{fetch('/api/stats?sample='+sample).then(r=>{if(!r.ok)throw Error();return r.json()}).then(set).catch(()=>fail(true))},[])
 return d?<Explorer d={d} me={me}/>:<p>{error?'Could not load stats. Sign in again and retry.':'Loading league stats…'}</p>
}

