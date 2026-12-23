import React,{useState,useEffect} from 'react'
import {send} from './Shared'
import {names} from './league'
export type Me={username:string,golfer:string|null}
export const returnLink='?next='+encodeURIComponent(location.pathname+location.search)
const target=new URLSearchParams(location.search).get('next')||'/account'
const next=/^\/[a-z]+(\/[a-z]+)*(\?[a-z0-9=&]+)?$/i.test(target)?target:'/account'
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
export function Account({page,me}:{page:string,me?:Me|null}){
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
   <form onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));run(async()=>{await send('/api/profile',values);location.assign(next)})}}>
   <label>Sample golfer for substitute claims<select name="golfer" defaultValue={me.golfer||''}><option value="">Choose a golfer</option>{names.map((team,i)=><optgroup key={i} label={'Team '+(i+1)}>{team.split('|').map(n=><option key={n}>{n}</option>)}</optgroup>)}</select></label>
   <button className="primary" disabled={busy}>Save profile</button></form>
   <p>The home dashboard still previews Scott’s team.</p>
   <a className="row" href="/results">Weekly results →</a><a className="row" href="/substitutes">Substitute board →</a>
   <details><summary>Password and recovery</summary>
   <form onSubmit={e=>{
    e.preventDefault()
    const v=Object.fromEntries(new FormData(e.currentTarget))
    run(async()=>{if(!v.password)delete v.password;show((await send('/api/security',v)).recovery)})
   }}>
   <label>Current password<input required type="password" name="current" autoComplete="current-password"/></label>
   <label>New password (optional)<input minLength={12} maxLength={128} type="password" name="password" autoComplete="new-password"/></label>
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
 {register&&<p>Use a unique username for the scoring log. Registered testers can edit all sample matches.</p>}
 <label>Username<input required autoComplete="username" name="username" minLength={3} maxLength={32} pattern="[A-Za-z0-9_.\-]{3,32}"/></label>
 {register&&<small>3–32 letters, numbers, periods, underscores or hyphens</small>}
 {reset&&<label>Single-use recovery code<input required name="code" autoComplete="off"/></label>}
 <label>{reset?'New password':'Password'}<input required name="password" minLength={12} maxLength={128} type={visible?'text':'password'} autoComplete={register||reset?'new-password':'current-password'}/></label>
 {(register||reset)&&<><small>Use at least 12 characters.</small><label>Confirm password<input required name="confirm" type={visible?'text':'password'} autoComplete="new-password"/></label></>}
 <button type="button" onClick={()=>reveal(!visible)}>{visible?'Hide':'Show'} password</button>
 {status}<button className="primary" disabled={busy}>{busy?'Working…':register?'Create account':page}</button>
 {register||reset?<a href={'/login'+suffix}>Back to sign in</a>:<div className="identity"><a href={'/register'+suffix}>Create account</a><a href={'/recover'+suffix}>Forgot password?</a></div>}
 </form>
}
