async function start(){
 const r=await fetch('/api/league',{cache:'no-store'})
 if(!r.ok)throw Error()
 ;(window as any).league=await r.json()
 await import('./main')
}
start().catch(()=>{document.getElementById('root')!.textContent='League unavailable. Refresh to retry.'})
