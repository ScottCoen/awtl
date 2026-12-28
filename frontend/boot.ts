async function start(){
 if(['/login','/register','/recover'].includes(location.pathname)){
   ;(window as any).league={teams:[],weeks:[{matches:[]}],cards:{},notices:[]}
   await import('./main')
   return
 }
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
 const r=await fetch('/api/league',{cache:'no-store'})
 if(r.status===401)return location.replace('/login?next='+encodeURIComponent(location.pathname+location.search))
 if(!r.ok)throw Error()
 ;(window as any).league=await r.json()
 await import('./main')
}
start().catch(()=>{document.getElementById('root')!.textContent='League unavailable. Refresh to retry.'})
