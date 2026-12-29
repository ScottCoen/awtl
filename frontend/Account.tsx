import {teamName} from './league'
import React,{useState,useEffect} from 'react'
import {send} from './Shared'
import {names} from './league'
export type Me={eligible:boolean,forward:boolean,mail:boolean,username:string,golfer:string|null,team:number|null,role:string}
export const returnLink='?next='+encodeURIComponent(location.pathname+location.search)
const target=new URLSearchParams(location.search).get('next')||'/'
const next=/^\/[a-z]+(\/[a-z-]+)*(\?[^#\\]*)?$/i.test(target)?target:'/'
const suffix='?next='+encodeURIComponent(next)

export function useMe(){
 const [me,set]=useState<Me|null>()
 useEffect(()=>{fetch('/api/me',{cache:'no-store'}).then(r=>r.json()).then(set).catch(()=>set(null))},[])
 return me
}
export function Gate(){
 return <div className="gate"><h2>League members</h2><p>Sign in to continue to this page.</p>
 <a className="primary" href={'/login'+returnLink}>Sign in</a>
 <a href={'/register'+returnLink}>Create an account</a></div>
}
export function useMinimum(){
 const [min,set]=useState(12)
 useEffect(()=>{fetch('/api/info').then(r=>r.json()).then(d=>set(d.minimum)).catch(()=>{})},[])
 return min
}
export function Account({page,me}:{page:string,me?:Me|null}){
 const minimum=useMinimum()
 const [code,show]=useState('')
 const [notice,say]=useState('')
 const [busy,wait]=useState(false)
 const [visible,reveal]=useState(false)
 const register=page==='Register',reset=page==='Reset password',profile=page==='My account'
 async function run(task:()=>Promise<void>){
  wait(true);say('')
  try{await task()}catch(e){say((e as Error).message)}finally{wait(false)}
 }
 const status=notice&&<p role="status">{notice}</p>
 if(code)return <div className="gate"><h2>Save your recovery code</h2><p>Keep this single-use code somewhere private. It replaces any earlier code and is only displayed once.</p>
 <code>{code}</code><a className="primary" href={next}>Continue</a></div>
 if(profile){
  if(me===undefined)return <p>Loading…</p>
  if(!me)return <Gate/>
  return <div className="account"><div className="identity"><b>@{me.username}</b><button onClick={()=>run(async()=>{await send('/api/logout',{});location.replace('/login')})}>Sign out</button></div>
   <p>Your username appears in the scoring activity log.</p>
   <h3>{me.role} · {me.golfer?me.golfer+' · '+teamName(me.team):'No golfer linked'}</h3>
   {!me.golfer&&<p>Ask an administrator to link your username to a golfer.</p>}
   {me.eligible&&me.team&&<div><h3>My tees · {me.forward?'Forward':'White'}</h3><p>Applies to unfinalized matches, including when you sub.</p>
   <button disabled={busy} onClick={()=>run(async()=>{await send('/api/tees',{golfer:me.golfer,forward:!me.forward},'PUT');location.reload()})}>Switch to {me.forward?'white':'forward'} tees</button></div>}
   {me.golfer&&!me.eligible&&<p>Over 60? Ask an admin to enable forward tees for your golfer.</p>}
   {me.golfer&&<button disabled={busy} onClick={()=>run(async()=>{await send('/api/preferences',{enabled:!me.mail});location.reload()})}>{me.mail?'Turn off league emails':'Opt in to league emails'}</button>}
   {me.role!=='Member'&&<a className="row" href="/admin">{me.role==='Admin'?'Administration':'Manage team'} →</a>}
   <a className="row" href="/results">Weekly results →</a><a className="row" href="/substitutes">Substitute board →</a>
   <details><summary>Password and recovery</summary>
   <form onSubmit={e=>{
    e.preventDefault()
    const v=Object.fromEntries(new FormData(e.currentTarget))
    run(async()=>{if(!v.password)delete v.password;show((await send('/api/security',v)).recovery)})
   }}>
   <label>Current password<input required type="password" name="current" autoComplete="current-password"/></label>
   <label>New password (optional)<input minLength={minimum} maxLength={128} type="password" name="password" autoComplete="new-password"/></label>
   <p>Leave blank to replace only your recovery code. Changing the password signs out other devices.</p>
   <button disabled={busy} className="primary">Update and issue new code</button></form></details>{status}</div>
 }
 return <form className="account" onSubmit={e=>{
  e.preventDefault()
  const data=Object.fromEntries(new FormData(e.currentTarget))
  run(async()=>{
   if((register||reset)&&data.password!==data.confirm)throw Error('Passwords do not match.')
   delete data.confirm
   const response=await send('/api/account/'+(register?'register':reset?'recover':'login'),data)
   if(response.recovery)show(response.recovery)
   else location.replace(next)
  })
 }}>
 <div className="course memberBanner"><b>White Tee League</b></div>
 {register&&<p>Use a unique username for the scoring log. An administrator will link your account to a golfer.</p>}
 <label>Username<input required autoComplete="username" name="username" minLength={3} maxLength={32} pattern="[A-Za-z0-9_.\-]{3,32}"/></label>
 {register&&<small>3–32 letters, numbers, periods, underscores or hyphens</small>}
 {reset&&<button type="button" disabled={busy} onClick={e=>{const username=new FormData(e.currentTarget.form!).get('username');if(!username)return say('Enter your username first.');run(async()=>say((await send('/api/email-recovery',{username})).message))}}>Email me a code</button>}
 {reset&&<label>Single-use recovery code<input required name="code" autoComplete="off"/></label>}
 <label>{reset?'New password':'Password'}<input required name="password" minLength={minimum} maxLength={128} type={visible?'text':'password'} autoComplete={register||reset?'new-password':'current-password'}/></label>
 {(register||reset)&&<><small>Use at least {minimum} characters.</small><label>Confirm password<input required name="confirm" type={visible?'text':'password'} autoComplete="new-password"/></label></>}
 <button type="button" onClick={()=>reveal(!visible)}>{visible?'Hide':'Show'} password</button>
 {status}<button className="primary" disabled={busy}>{busy?'Working…':register?'Create account':page}</button>
 {register||reset?<a href={'/login'+suffix}>Back to sign in</a>:<div className="identity"><a href={'/register'+suffix}>Create account</a><a href={'/recover'+suffix}>Forgot password?</a></div>}
 </form>
}

