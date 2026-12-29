"""League office workflows. Every change uses the same transaction and role checks as scoring."""
import os, secrets, re, smtplib, ssl, copy
from datetime import date
from email.message import EmailMessage
from fastapi import BackgroundTasks,APIRouter,Request,Response,HTTPException
from sqlalchemy import text
from psycopg.types.json import Jsonb
from pydantic import BaseModel
import shared as app
import seasons as store
from seasons import ctx,check,fail
from rules import playing,championship,handicap,score,standings

router=APIRouter(prefix='/api')
def bump(c):
    c.execute(text('UPDATE seasons SET revision=revision+1 WHERE key=:k'),dict(k=ctx().key))

def address(value):
    return bool(re.fullmatch(r'[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}',value))

def enqueue(c,subject,message,names=None):
    rows=c.execute(text("""SELECT DISTINCT g.email,g.name FROM golfers g JOIN scorers s ON s.linked=g.name
        WHERE s.enabled AND s.mail_opt AND NOT g.retired AND g.email<>''"""))
    for email,name in rows:
        if (names is None or name in names) and address(email):
            c.execute(text('INSERT INTO mail_queue(recipient,subject,message) VALUES(:r,:s,:m)'),
                      dict(r=email,s=subject,m=message))

def notify_opening(c,w,m,body,player):
    game=app.fixture(w,m)
    names={p['name'] for p in app.options(w,m,app.latest(c,w),app.weekly_pool(c,w))}
    team=game['b'] if body.side else m
    day=ctx().data['weeks'][w-1]['iso']
    tee=game['first' if body.pair<2 else 'second']
    enqueue(c,f'White Tee League · Substitute needed for {store.team_label(team)}',
            f'{player} needs coverage on {day} at {tee}, {game["course"]}, {game["nine"]} nine.\n{body.note}\nOpen the substitute board to claim this spot.',names)

def enabled():
    return all(os.getenv(x) for x in ('SMTP_HOST','SMTP_FROM','SMTP_USERNAME','SMTP_PASSWORD')) and os.getenv('LEAGUE_SEND')=='yes'

def send_recovery(name):
    code=secrets.token_urlsafe(24)
    with app.db.begin() as c:
        recipient=c.scalar(text("""UPDATE scorers s SET email_sent=now(),email_code=:digest
            FROM golfers g WHERE s.linked=g.name AND s.username=:name AND s.enabled AND s.mail_opt
            AND g.email<>'' AND NOT g.retired AND (s.email_sent IS NULL OR s.email_sent<now()-interval '10 minutes')
            RETURNING g.email"""),dict(name=name,digest=app.digest(code)))
    if not recipient or not address(recipient):return
    msg=EmailMessage()
    msg['From']=os.environ['SMTP_FROM']
    msg['To']=recipient
    msg['Subject']='White Tee League recovery code'
    msg.set_content('This single-use code expires in 15 minutes. Ignore it if you did not request it.\n'+code)
    try:
        with smtplib.SMTP(os.environ['SMTP_HOST'],int(os.getenv('SMTP_PORT','587')),timeout=8) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ['SMTP_USERNAME'],os.environ['SMTP_PASSWORD'])
            smtp.send_message(msg)
    except (OSError,smtplib.SMTPException):
        return

@router.post('/email-recovery')
def recovery(body:dict,request:Request,tasks:BackgroundTasks):
    app.write_check(request)
    check(enabled(),'Email is disabled. Use your saved recovery code.')
    tasks.add_task(send_recovery,str(body.get('username',''))[:32].lower())
    return dict(message='If your account is linked and opted in, check your email for a 15-minute code.')

def championship_handicaps(c):
    by_name={}
    for row in store.past(c):
        by_name.setdefault(row['name'],[]).append(row['gross'])
    d=ctx().data
    result={}
    for team in d['teams']:
        for p in team:
            n=p['name']
            value=handicap(by_name.get(n,[]),d['rules'])
            result[n]=playing(p['full'] if value is None else value)
    return result

def dispatch(c):
    check(enabled(),'SMTP is disabled. Configure a mail secret and enable delivery first.')
    c.execute(text("""UPDATE mail_queue m SET status='Discarded' WHERE status='Queued'
        AND NOT EXISTS(SELECT 1 FROM golfers g JOIN scorers s ON g.name=s.linked
        WHERE g.email=m.recipient AND s.enabled AND s.mail_opt AND NOT g.retired)"""))
    rows=c.execute(text("SELECT * FROM mail_queue WHERE status='Queued' ORDER BY id LIMIT 100 FOR UPDATE")).all()
    sent=0
    try:
        with smtplib.SMTP(os.environ['SMTP_HOST'],int(os.getenv('SMTP_PORT','587')),timeout=8) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ['SMTP_USERNAME'],os.environ['SMTP_PASSWORD'])
            for r in rows:
                msg=EmailMessage()
                msg['From']=os.environ['SMTP_FROM']
                msg['To']=r.recipient
                msg['Subject']=r.subject
                msg.set_content(r.message)
                try:
                    smtp.send_message(msg)
                    c.execute(text("UPDATE mail_queue SET status='Sent' WHERE id=:i"),dict(i=r.id))
                    sent+=1
                except (OSError,smtplib.SMTPException):
                    break
    except (OSError,smtplib.SMTPException):
        return f'{sent} sent. Check SMTP settings before retrying.'
    return f'{sent} sent. Check the queue for remaining messages.'

@router.get('/office')
def office(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with app.transaction(request) as c:
        app.require_admin(c,request)
        rows=c.execute(text('SELECT * FROM seasons ORDER BY created DESC')).mappings().all()
        return dict(seasons=rows,golfers=store.records(c),notices=c.execute(text('SELECT * FROM notices ORDER BY id DESC')).mappings().all(),
            enrolled=c.scalar(text('SELECT count(*) FROM scorers WHERE enabled')),
            mail=c.execute(text('SELECT id,recipient,subject,status,created FROM mail_queue ORDER BY id DESC LIMIT 200')).mappings().all(),
            championshipHcp=championship_handicaps(c),smtp=enabled(),host=os.getenv('SMTP_HOST',''),sender=os.getenv('SMTP_FROM',''),finals=ctx().finals)

@router.get('/reports')
def reports(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with app.transaction(request) as c:
        u=app.signed(c,request)
        seasons=[]
        for s in c.execute(text("SELECT * FROM seasons WHERE status!='Draft' ORDER BY created DESC")):
            weeks=c.execute(text('SELECT result FROM finals WHERE season=:k ORDER BY week'),dict(k=s.key)).scalars().all()
            seasons.append(dict(title=s.definition['title'],key=s.key,teams=s.definition['teams'],captains=s.definition['captains'],weeks=weeks,
                                standings=standings(s.definition,weeks),championship=s.championship))
        return dict(rounds=store.past(c),seasons=seasons,me=u.golfer)

def validate_season(c,d,live):
    known={p['name'] for p in store.records(c) if not p['retired']}
    store.validate(d,known,live)
    if live:
        before=store.past(c,d['weeks'][0]['date'])
        for row in d['teams']:
            for p in row:
                if sum(r['name']==p['name'] for r in before)<3:
                    check(p.get('approved') is True,'Approve a provisional handicap for '+p['name'])

def assign_captains(c,d,reset):
    if reset:
        c.execute(text("UPDATE scorers SET role='Member' WHERE role IN ('Captain','Vice Captain')"))
    for name in d.get('captains',{}).values():
        if name:
            c.execute(text("UPDATE scorers SET role='Captain' WHERE linked=:n AND enabled AND role='Member'"),dict(n=name))

def save_season(c,body):
    key=body.get('key')
    d=body['definition']
    if not key:
        validate_season(c,d,False)
        key=secrets.token_hex(8)
        c.execute(text("INSERT INTO seasons(key,definition,status) VALUES(:k,:d,'Draft')"),dict(k=key,d=Jsonb(d)))
        return dict(message='Draft created.',key=key)
    existing=c.execute(text('SELECT * FROM seasons WHERE key=:k FOR UPDATE'),dict(k=key)).first()
    check(existing and existing.status!='Archived','Archived seasons are read only. Copy one to begin a new draft.')
    check(existing.revision==body['revision'],'Someone changed this season. Reload before editing.')
    publish=body.get('publish',False)
    active=existing.status=='Published'
    validate_season(c,d,active or publish)
    if active:
        old=existing.definition
        touched=set(c.execute(text("""SELECT week FROM league_edits WHERE season=:k UNION SELECT week FROM coverage WHERE season=:k
            UNION SELECT week FROM rotation WHERE season=:k UNION SELECT week FROM finals WHERE season=:k"""),dict(k=key)).scalars())
        if touched:
            check(all(d[x]==old[x] for x in ['year','teams','rules']),'Season already has records. Copy to a draft to change teams, year or rules.')
            for w in touched:
                check(len(d['weeks'])>=w,'Cannot remove a recorded week.')
                a,b=old['weeks'][w-1],d['weeks'][w-1]
                check(all(a[x]==b[x] for x in ['date','matches','off']),'Cannot change a recorded weekly schedule.')
                if w in ctx().finals:check(a==b,'Reopen the week before editing it.')
                for match in a['matches']:
                    name=match['course']
                    check(old['cards'][name]==d['cards'][name],'This scorecard is in use. Save changes in a draft for next season.')
        if old.get('captains')!=d.get('captains'):
            for i,team in enumerate(d['teams'],1):
                captain=d['captains'].get(str(i))
                if captain!=old.get('captains',{}).get(str(i)):
                    for p in team:
                        c.execute(text("""UPDATE scorers SET role=CASE WHEN linked=:cap AND enabled THEN 'Captain'
                            WHEN role='Captain' THEN 'Member' ELSE role END WHERE linked=:n AND role<>'Admin'"""),
                            dict(n=p['name'],cap=captain))
    elif publish:
        check(not c.scalar(text("SELECT 1 FROM coverage WHERE status='Open' AND season=:k LIMIT 1"),dict(k=ctx().key)),'Close open requests before switching seasons.')
        c.execute(text("UPDATE seasons SET status='Archived',revision=revision+1 WHERE status='Published'"))
        assign_captains(c,d,True)
        c.execute(text("UPDATE mail_queue SET status='Discarded' WHERE status='Queued'"))
    c.execute(text('UPDATE seasons SET definition=:d,revision=revision+1,status=:status WHERE key=:k'),
              dict(d=Jsonb(d),k=key,status='Published' if publish or active else 'Draft'))
    return dict(message='Season published.' if publish else 'Season saved.',key=key)

def finalize(c,user,w):
    runtime=ctx()
    check(1<=w<=len(runtime.schedule),'Invalid week.')
    check(w==len(runtime.finals)+1,'Finalize weeks in order.')
    week=runtime.data['weeks'][w-1]
    result=dict(date=week['iso'],week=w,forward=week['forward'],handicaps=week['handicaps'],games=[])
    check(not c.scalar(text("SELECT 1 FROM coverage WHERE season=:s AND week=:w AND status='Open'"),dict(s=runtime.key,w=w)),'Resolve open substitute requests first.')
    if not week.get('cancelled'):
        states=app.latest(c,w)
        pool=app.weekly_pool(c,w)
        for m in week['matches']:
            a=m['a']
            game=dict(m,pairs=[])
            for i,pair in enumerate(app.groups(w,a,pool)):
                state=states.get((a,i),{})
                players=[next((p for p in pool if p['name']==sub),pair[k]) for sub,k in zip(state.get('subs',['','']),['left','right'])]
                try:
                    draft=state.get('draft')
                    result_pair=score(draft,players,runtime.data['cards'][m['course']],m['nine'])
                    for j,p in enumerate(result_pair):
                        p['forward']=players[j]['forward']
                        p['sub']=bool(state.get('subs',['',''])[j])
                        if draft['detail'] and p['exception']=='normal':
                            p['holes']=[h[j] for h in draft['holes']]
                    game['pairs'].append(result_pair)
                except ValueError as e:
                    fail(f"{store.team_label(a)} vs {store.team_label(m['b'])}, pair {i+1}: {e}")
            result['games'].append(game)
    else:
        result['cancelled']=True
    c.execute(text('INSERT INTO finals(season,week,result,scorer) VALUES(:s,:w,:r,:u)'),dict(s=runtime.key,w=w,r=Jsonb(result),u=user.username))
    bump(c)

def import_rounds(c,rows,commit):
    check(0<len(rows)<=50000,'Import 1–50,000 rows at a time.')
    directory={p['name'].casefold():p for p in store.records(c)}
    pending=[];seen=set();duplicates=missing=0
    past={(r['name'],r['date']):r['gross'] for r in store.past(c)}
    for idx,r in enumerate(rows,2):
        if r['gross'] in ('','99',99):missing+=1;continue
        n=r['name'].strip()
        day=date.fromisoformat(r['date'])
        check(day.isoformat()<ctx().data['weeks'][0]['iso'],f'Line {idx} must precede the published season.')
        check(n.casefold() in directory,f'Line {idx}: add golfer {n} to the directory first.')
        p=directory[n.casefold()]
        g=int(r['gross'])
        check(9<=g<=90,f'Line {idx}: expected gross 9–90.')
        key=(p['name'],day.isoformat())
        if key in past:
            check(past[key]==g,f'Line {idx}: conflicting existing round.')
            duplicates+=1;continue
        check(key not in seen,f'Duplicate golfer/date on line {idx}.')
        seen.add(key)
        pending.append(dict(id=p['id'],day=day,g=g,c=r.get('course',''),t=r.get('team','')))
    if commit and pending:
        check(not ctx().finals,'Import before finalizing the active season.')
        c.execute(text('INSERT INTO imported_rounds VALUES(:id,:day,:g,:c,:t)'),pending)
        bump(c)
    return dict(message=f"{len(pending)} {'imported' if commit else 'ready'}, {duplicates} existing, {missing} empty or 99 skipped.")

@router.post('/preferences')
def preferences(body:dict,request:Request):
    app.write_check(request)
    with app.transaction(request) as c:
        u=app.signed(c,request)
        if body.get('enabled'):
            check(c.scalar(text("SELECT 1 FROM golfers WHERE name=:n AND email<>''"),dict(n=u.golfer)),'Ask an admin to add your email to your linked golfer.')
        c.execute(text('UPDATE scorers SET mail_opt=:v WHERE id=:id'),dict(v=bool(body.get('enabled')),id=u.id))

@router.post('/office/{action}')
def manage(action:str,body:dict,request:Request):
    app.write_check(request)
    with app.transaction(request) as c:
        u=app.require_admin(c,request)
        recalculate=action in ('reopen','finalize','import','season')
        if recalculate:
            app.capture_pairs(c)
        out=dict(message='Saved.')
        try:
            if action=='season':
                out=save_season(c,body)
            elif action=='golfer':
                name=body['name'].strip()
                check(store.clean(name),'Enter a unique name without pipe characters.')
                email=body.get('email','').strip()
                check(not email or address(email),'Invalid email address.')
                estimate=float(body['estimate'])
                check(-90<=estimate<=90,'Invalid estimate.')
                args=dict(n=name,e=email,h=estimate,r=bool(body.get('retired')),notes=body.get('notes','')[:500])
                if body.get('id'):
                    args['i']=body['id']
                    old=c.execute(text('SELECT * FROM golfers WHERE id=:i'),args).one()
                    check(old.name==name,'Golfer identity is permanent. Edit contact information instead.')
                    check(not args['r'] or name not in ctx().teams,'Cannot retire a current team member.')
                    if email!=old.email:
                        c.execute(text('UPDATE scorers SET mail_opt=false,email_code=NULL WHERE linked=:n'),args)
                    c.execute(text('UPDATE golfers SET email=:e,estimate=:h,retired=:r,notes=:notes WHERE id=:i'),args)
                else:
                    check(not c.scalar(text('SELECT 1 FROM golfers WHERE lower(name)=lower(:n)'),args),'A golfer with this name already exists.')
                    c.execute(text('INSERT INTO golfers(name,email,estimate,retired,notes) VALUES(:n,:e,:h,:r,:notes)'),args)
                if 'tees' in body:
                    check(body['tees'] in ('white','eligible','forward'),'Select a valid tee setting.')
                    c.execute(text("UPDATE golfers SET forward_eligible=:eligible,use_forward=:forward WHERE name=:n"),
                              dict(eligible=body['tees']!='white',forward=body['tees']=='forward',n=name))
                    app.log(c,u,'Tee setting',name,dict(tees=body['tees']))
            elif action=='finalize':
                finalize(c,u,int(body['week']))
            elif action=='reopen':
                w=int(body['week'])
                check(w in ctx().finals and body.get('reason','').strip(),'Choose a finalized week and enter a correction reason.')
                app.log(c,u,'Reopen for correction',ctx().key,dict(reason=body['reason'],prior=[v for k,v in ctx().finals.items() if k>=w],championship=ctx().data.get('championship')))
                c.execute(text('DELETE FROM finals WHERE season=:s AND week>=:w'),dict(s=ctx().key,w=w))
                c.execute(text('UPDATE seasons SET championship=NULL WHERE key=:s'),dict(s=ctx().key))
                bump(c)
            elif action=='championship':
                d=ctx().data
                check(len(ctx().finals)==len(d['weeks']),'Finalize all regular weeks first.')
                rows=d['standings']
                chosen=body['teams']
                check(len(rows)>=4 and len(chosen)==4 and len(set(chosen))==4,'Choose four teams.')
                cutoff=tuple(rows[3][k] for k in ('points','head','bonus'))
                for r in rows:
                    rank=tuple(r[k] for k in ('points','head','bonus'))
                    check((r['team'] in chosen and rank>=cutoff) or (r['team'] not in chosen and rank<=cutoff),'Only tied qualifiers may be changed.')
                if len(rows)>4 and tuple(rows[4][k] for k in ('points','head','bonus'))==cutoff:
                    check(body.get('decision','').strip(),'Record the qualification coin flip.')
                result=championship(d,chosen,body['gross'],championship_handicaps(c))
                leader=result['teams'][0]
                tie=[r['team'] for r in result['teams'] if (r['net'],r['points'])==(leader['net'],leader['points'])]
                winner=tie[0] if len(tie)==1 else body.get('winner')
                check(winner in tie,'Record the coin flip winner among '+', '.join(store.team_label(t) for t in tie))
                result.update(winner=winner,decision=body.get('decision',''),course=body['course'],date=body['date'])
                check(body['course'] in d['cards'] and date.fromisoformat(body['date'])>date.fromisoformat(d['weeks'][-1]['iso']),'Select course and a date after regular play.')
                app.log(c,u,'Championship result',ctx().key,dict(prior=d.get('championship'),result=result))
                c.execute(text('UPDATE seasons SET championship=:r WHERE key=:k'),dict(r=Jsonb(result),k=ctx().key))
                bump(c)
            elif action=='import':
                out=import_rounds(c,body['rows'],body.get('commit') is True)
            elif action=='announce':
                check(store.clean(body['title']) and 0<len(body['message'].strip())<=2000,'Enter a short title and message.')
                c.execute(text('INSERT INTO notices(title,message,urgent) VALUES(:title,:message,:urgent)'),body)
                if body.get('queue'):enqueue(c,body['title'],body['message'])
            elif action=='hide':
                c.execute(text('UPDATE notices SET visible=false WHERE id=:id'),body)
            elif action=='reminder':
                w=int(body['week'])
                d=ctx().data['weeks'][w-1]
                if body.get('results'):
                    check(w in ctx().finals,'Finalize the week first.')
                    enqueue(c,'White Tee League results',f"Week {w} results are posted for {d['date']}. Sign in and select Results.")
                else:
                    store.editable(w)
                    pool=app.weekly_pool(c,w)
                    states=app.latest(c,w)
                    for m in d['matches']:
                        for i,g in enumerate(app.groups(w,m['a'],pool)):
                            subs=states.get((m['a'],i),{}).get('subs',['',''])
                            recipients={subs[0] or g['left']['name'],subs[1] or g['right']['name']}
                            enqueue(c,'White Tee League reminder',f"{d['iso']} · {m['course']} · {m['nine']} nine · {g['time']} · {store.team_label(m['a'])} vs {store.team_label(m['b'])}",recipients)
            elif action=='send':
                out['message']=dispatch(c)
            elif action=='discard':
                c.execute(text("UPDATE mail_queue SET status='Discarded' WHERE status='Queued' AND id=:id"),body)
            else:fail('Unknown action.')
        except (KeyError,ValueError,TypeError,IndexError,AttributeError) as e:
            fail('Check the form values. '+str(e)[:120])
        if recalculate:
            app.realign_requests(c)
        app.log(c,u,action,body.get('key') or ctx().key,dict(message=out['message'],week=body.get('week'),name=body.get('name')))
        return out
