from typing import Literal
import os
minimum=4 if os.getenv('LEAGUE_ENV')=='homelab' else 12
import json
import secrets
from hashlib import sha256
from threading import Lock
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import text
from psycopg.types.json import Jsonb

router = APIRouter(prefix="/api")
hasher = PasswordHasher()
auth_lock = Lock()
cookie = "__Host-league"
schema = """
CREATE TABLE IF NOT EXISTS scorers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text UNIQUE NOT NULL, password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS scorer_sessions (
    digest text PRIMARY KEY, scorer bigint REFERENCES scorers NOT NULL,
    expires timestamptz NOT NULL DEFAULT now()+interval '14 days'
);
CREATE TABLE IF NOT EXISTS league_edits (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    season text NOT NULL, week int NOT NULL, matchup int NOT NULL,
    pair int NOT NULL, actor bigint REFERENCES scorers NOT NULL,
    recorded timestamptz DEFAULT clock_timestamp() NOT NULL,
    before_state jsonb, after_state jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS league_edits_lookup ON league_edits(season,week,matchup,pair,id);
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS recovery text;
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS golfer text;
CREATE TABLE IF NOT EXISTS coverage (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 season text NOT NULL, week int NOT NULL, matchup int NOT NULL,
 pair int NOT NULL, side int NOT NULL, owner_id bigint REFERENCES scorers NOT NULL,
 note text NOT NULL, status text NOT NULL DEFAULT 'Open',
 created timestamptz DEFAULT now() NOT NULL, handled_by bigint REFERENCES scorers,
 substitute text
);
CREATE UNIQUE INDEX IF NOT EXISTS open_slot ON coverage(season,week,matchup,pair,side) WHERE status='Open';
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'Member';
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS linked text;
CREATE UNIQUE INDEX IF NOT EXISTS one_link ON scorers(linked);
CREATE TABLE IF NOT EXISTS management_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recorded timestamptz DEFAULT now(),
 who text NOT NULL, action text NOT NULL, subject text NOT NULL, details jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS rotation (
 season text, week int, team int, golfer text NOT NULL, PRIMARY KEY(season,week,team)
);


"""


def install(engine):
    global db
    db = engine
    with db.begin() as conn:
        for statement in schema.split(';'):
            conn.execute(text(statement))
        seasons.install(conn)

def digest(token):
    return sha256(token.encode()).hexdigest()

def actor(c, req):
    return c.execute(text("""SELECT u.id,u.username,u.linked AS golfer,u.role,u.mail_opt FROM scorer_sessions s
        JOIN scorers u ON u.id=s.scorer WHERE u.enabled AND digest=:key AND expires>now()"""),
        dict(key=digest(req.cookies.get(cookie,'')))).first()

def write_check(req):
    if req.headers.get('x-league') != '1':
        raise HTTPException(403, 'Use the league website.')

class Credentials(BaseModel):
    code: str = Field(default='',max_length=128)
    username: str = Field(pattern=r'^[a-zA-Z0-9_.-]{3,32}$')
    password: str = Field(min_length=minimum,max_length=128)

@router.post('/account/{action}')
def account(action:str, body:Credentials, request:Request, response:Response):
    write_check(request)
    name = body.username.lower()
    with auth_lock, db.begin() as c:
        if action=='register':
            uid=c.scalar(text("""INSERT INTO scorers(username,password_hash)
                VALUES(:name,:pw) ON CONFLICT DO NOTHING RETURNING id"""),
                dict(name=name,pw=hasher.hash(body.password)))
            if not uid:
                raise HTTPException(409,'Username already taken.')
        elif action=='recover':
            uid=c.scalar(text("""UPDATE scorers SET recovery=NULL,email_code=NULL,password_hash=:pw
                WHERE enabled AND username=:name AND (recovery=:code OR (email_code=:code AND email_sent>now()-interval '15 minutes')) RETURNING id"""),
                dict(name=name,pw=hasher.hash(body.password),code=digest(body.code.strip())))
            if not uid:
                raise HTTPException(400,'Check the username and unused recovery code.')
            c.execute(text('DELETE FROM scorer_sessions WHERE scorer=:uid'),dict(uid=uid))

        elif action=='login':
            row=c.execute(text('SELECT * FROM scorers WHERE enabled AND username=:name'),dict(name=name)).first()
            try:
                if not row or not hasher.verify(row.password_hash,body.password):
                    raise VerifyMismatchError()
            except VerifyMismatchError:
                raise HTTPException(401,'Check your username and password.')
            uid=row.id
        else:
            raise HTTPException(404)
        recovery=None
        if action!='login':
            recovery=secrets.token_urlsafe(24)
            c.execute(text('UPDATE scorers SET recovery=:code WHERE id=:uid'),dict(uid=uid,code=digest(recovery)))
        token=secrets.token_urlsafe(32)
        c.execute(text('DELETE FROM scorer_sessions WHERE expires<=now() OR digest=:key'),
                  dict(key=digest(request.cookies.get(cookie,''))))
        c.execute(text('INSERT INTO scorer_sessions(digest,scorer) VALUES(:key,:uid)'),dict(key=digest(token),uid=uid))
    response.set_cookie(cookie,token,secure=True,httponly=True,samesite='lax',max_age=1209600)
    response.headers['Cache-Control']='no-store'
    return dict(username=name,recovery=recovery)

@router.post('/logout')
def logout(request:Request,response:Response):
    write_check(request)
    with transaction(request) as c:
        c.execute(text('DELETE FROM scorer_sessions WHERE digest=:key'),dict(key=digest(request.cookies.get(cookie,''))))
    response.delete_cookie(cookie,secure=True)

def fixture(w,m):
    if not 1<=w<=len(ctx().schedule) or str(m) not in ctx().schedule[w-1]['matches']:
        raise HTTPException(404,'Unknown matchup.')
    return ctx().schedule[w-1]['matches'][str(m)]

def latest(c,w):
    rows=c.execute(text("""SELECT DISTINCT ON (matchup,pair) matchup,pair,id,after_state
        FROM league_edits WHERE season=:s AND week=:w ORDER BY matchup,pair,id DESC"""),dict(s=ctx().key,w=w))
    return {(r.matchup,r.pair):dict(version=r.id,**r.after_state) for r in rows}

def options(w,m,states,pool):
    opponent=fixture(w,m)['b']
    used={name for state in states.values() for name in state['subs']}
    return [p for p in pool if p['team'] not in (m,opponent) and p['name'] not in used]

@router.get('/games/{w}/{m}')
def game(w:int,m:int,request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        user=signed(c,request)
        fixture(w,m)
        states=latest(c,w)
        pool=weekly_pool(c,w)
        pairs=[states.get((m,i),dict(version=0,subs=['',''],draft=None)) for i in range(4)]
        history=[]
        if user:
            history=c.execute(text("""SELECT e.id,e.recorded,e.pair,u.username,e.before_state,e.after_state
                FROM league_edits e JOIN scorers u ON u.id=e.actor
                WHERE season=:s AND week=:w AND matchup=:m ORDER BY e.id DESC"""),
                dict(s=ctx().key,w=w,m=m)).mappings().all()
        else:
            for p in pairs:
                p['draft']=None
        openings=[dict(pair=r.pair,side=r.side) for r in c.execute(text(
            "SELECT pair,side FROM coverage WHERE season=:s AND week=:w AND matchup=:m AND status='Open'"),
            dict(s=ctx().key,w=w,m=m))]
        return dict(username=user.username if user else None,pairs=pairs,history=history,openings=openings,
                    pool=pool,leaders=lead_map(c),groups=groups(w,m,pool),rights=rights(user,w,m,states,pool),available=options(w,m,states,pool) if user else [])

class Draft(BaseModel):
    exception:Literal['normal','weather','absent0','absent1','late0','late1']='normal'
    detail:StrictBool
    gross:tuple[str,str]
    points:tuple[str,str]
    holes:list[tuple[str,str]]=Field(min_length=9,max_length=9)

class Change(BaseModel):
    version:int
    username:str
    draft:Draft
    subs:tuple[str,str]
    players:tuple[str,str]|None=None

def validate(d):
    def good(x,lo,hi):
        return x=='' or (len(x)<=2 and x.isascii() and x.isdigit() and lo<=int(x)<=hi)
    if not (all(good(x,9,90) for x in d.gross)
            and all(x=='P' or good(x,1,10) for row in d.holes for x in row)
            and (d.points==('','') or (all(x and good(x,0,18) for x in d.points) and sum(map(int,d.points))==18))):
        raise HTTPException(422,'Check gross scores (9–90) and hole points (0–18).')

def started(d):
    return d and (d.get('exception','normal')!='normal' or any(d['gross']+d['points']+[v for row in d['holes'] for v in row]))

@router.put('/games/{w}/{m}/{pair}')
def edit(w:int,m:int,pair:int,body:Change,request:Request):
    write_check(request)
    if not 0<=pair<4:
        raise HTTPException(404)
    validate(body.draft)
    with transaction(request) as c:
        fixture(w,m); seasons.editable(w)
        user=actor(c,request)
        if not user or user.username!=body.username:
            raise HTTPException(401,'Sign in again before saving.')
        return apply_change(c,user,w,m,pair,body)

def apply_change(c,user,w,m,pair,body,claim=False):

    # Serialize weekly writes so a sub cannot be booked into two different matches.
    c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
    states=latest(c,w)
    current=states.get((m,pair),{})
    if current.get('version',0)!=body.version:
        raise HTTPException(409,'Another scorer changed this pair. Review the latest entry.')
    previous=current.get('subs',['',''])
    pool=weekly_pool(c,w)
    permission=rights(user,w,m,states,pool)
    group=groups(w,m,pool)[pair]
    if not claim:
        if not permission['score'][pair] or any(n!=previous[i] and not permission['manage'][i] for i,n in enumerate(body.subs)):
            raise HTTPException(403,'You cannot edit this pair or lineup.')
        if body.players!=(group['left']['name'],group['right']['name']):
            raise HTTPException(409,'The rotation changed. Reload this matchup.')
    after=body.model_dump(mode='json',include={'draft','subs'})
    if after['draft']['exception']!= (current.get('draft') or {}).get('exception','normal') and not any(permission['manage']):
        raise HTTPException(403,'Special outcomes require a team officer.')
    if previous!=after['subs']:
        if started(current.get('draft')) or started(after['draft']):
            raise HTTPException(409,'Save an empty scorecard before changing players.')
        allowed={p['name'] for p in options(w,m,states,pool)}
        picked=[n for n in body.subs if n]
        if len(set(picked))!=len(picked) or any(n and n!=previous[i] and n not in allowed for i,n in enumerate(body.subs)):
            raise HTTPException(409,'That substitute is unavailable. Refresh and choose another.')
    for side,name in enumerate(after['subs']):
        if name!=previous[side] or started(after['draft']):
            c.execute(text("""UPDATE coverage SET status=:status,substitute=:sub,handled_by=:actor
                 WHERE season=:s AND week=:w AND matchup=:m AND pair=:i AND side=:side AND status='Open'"""),
                 dict(status='Filled' if name else 'Closed',sub=name or None,actor=user.id,s=ctx().key,w=w,m=m,i=pair,side=side))
        if name!=previous[side] and previous[side]:
            c.execute(text("""UPDATE coverage SET status='Replaced' WHERE season=:s AND week=:w AND matchup=:m
                AND pair=:i AND side=:side AND status='Filled'"""),dict(s=ctx().key,w=w,m=m,i=pair,side=side))
    return c.scalar(text("""INSERT INTO league_edits(season,week,matchup,pair,actor,before_state,after_state)
        VALUES(:s,:w,:m,:i,:a,:old,:new) RETURNING id"""),dict(s=ctx().key,w=w,m=m,i=pair,a=user.id,
        old=Jsonb(current) if current else None,new=Jsonb(after)))


def signed(c,request):
    user=actor(c,request)
    if not user:
        raise HTTPException(401,'Please sign in again.')
    return user

@router.get('/me')
def me(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        u=actor(c,request)
        if not u:return None
        tee=c.execute(text("SELECT forward_eligible,use_forward FROM golfers WHERE name=:n"),dict(n=u.golfer)).first()
        return dict(username=u.username,golfer=u.golfer,role=u.role,mail=u.mail_opt,team=ctx().teams.get(u.golfer),
                    eligible=bool(tee and tee.forward_eligible),forward=bool(tee and tee.use_forward))

class Security(BaseModel):
    current:str=Field(max_length=128)
    password:str|None=Field(default=None,min_length=minimum,max_length=128)

@router.post('/security')
def security(body:Security,request:Request,response:Response):
    write_check(request)
    response.headers['Cache-Control']='no-store'
    with auth_lock,db.begin() as c:
        u=signed(c,request)
        pw=c.scalar(text('SELECT password_hash FROM scorers WHERE id=:id FOR UPDATE'),dict(id=u.id))
        try:
            hasher.verify(pw,body.current)
        except VerifyMismatchError:
            raise HTTPException(400,'Check your current password.')
        if body.password:
            c.execute(text('UPDATE scorers SET password_hash=:pw WHERE id=:id'),dict(pw=hasher.hash(body.password),id=u.id))
            c.execute(text('DELETE FROM scorer_sessions WHERE scorer=:id AND digest<>:d'),
                      dict(id=u.id,d=digest(request.cookies[cookie])))
        code=secrets.token_urlsafe(24)
        c.execute(text('UPDATE scorers SET recovery=:code,email_code=NULL WHERE id=:id'),dict(code=digest(code),id=u.id))
        return dict(recovery=code)

@router.get('/week/{w}')
def weekly(w:int,request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        if not 1<=w<=len(ctx().schedule): raise HTTPException(404)
        user=signed(c,request)
        states=latest(c,w)
        board=c.execute(text("""SELECT r.id,r.matchup,r.pair,r.side,r.note,r.status,r.substitute,r.player,
            u.username AS author FROM coverage r JOIN scorers u ON u.id=r.owner_id
            WHERE season=:s AND week=:w ORDER BY r.id DESC"""),dict(s=ctx().key,w=w)).mappings().all()
        pool=weekly_pool(c,w)
        games={}
        for key in ctx().schedule[w-1]['matches']:
            m=int(key)
            games[key]=dict(pool=pool,groups=groups(w,m,pool),rights=rights(user,w,m,states,pool),available=options(w,m,states,pool),
                pairs=[states.get((m,i),dict(version=0,subs=['',''],draft=None)) for i in range(4)])
        return dict(games=games,board=board,team=ctx().teams.get(user.golfer),role=user.role,username=user.username,golfer=user.golfer)

class Opening(BaseModel):
    player:str
    matchup:int
    pair:int=Field(ge=0,le=3)
    side:int=Field(ge=0,le=1)
    note:str=Field(default='',max_length=240)

@router.post('/week/{w}/open')
def post_opening(w:int,body:Opening,request:Request):
    write_check(request)
    m=body.matchup
    with transaction(request) as c:
        fixture(w,m); seasons.editable(w)
        user=signed(c,request)
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        t=(m,fixture(w,m)['b'])[body.side]
        player=groups(w,m,weekly_pool(c,w))[body.pair][('left','right')[body.side]]['name']
        if not manages(user,t) and user.golfer!=player:
            raise HTTPException(403,'You can only request your own substitute.')
        if player!=body.player:
            raise HTTPException(409,'Lineup changed. Refresh before posting.')
        current=latest(c,w).get((m,body.pair),{})
        if current.get('subs',['',''])[body.side] or started(current.get('draft')):
            raise HTTPException(409,'This slot is filled or scoring has started.')
        posted=c.scalar(text("""INSERT INTO coverage(season,week,matchup,pair,side,note,owner_id,player)
              VALUES(:s,:w,:matchup,:pair,:side,:note,:u,:player) ON CONFLICT DO NOTHING RETURNING id"""),
              dict(s=ctx().key,w=w,u=user.id,**body.model_dump()))
        if not posted:
            raise HTTPException(409,'There is already an open request for this player.')
        from office import notify_opening
        notify_opening(c,w,m,body,player)
        return posted

@router.post('/week/{w}/requests/{rid}/{action}')
def respond(w:int,rid:int,action:str,request:Request):
    write_check(request)
    with transaction(request) as c:
        if not 1<=w<=len(ctx().schedule): raise HTTPException(404)
        if action=="claim": seasons.editable(w)
        user=signed(c,request)
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        row=c.execute(text("""SELECT * FROM coverage WHERE id=:id AND week=:w AND season=:s AND status='Open'
                         FOR UPDATE"""),dict(id=rid,w=w,s=ctx().key)).first()
        if not row:
            raise HTTPException(409,'This opening is no longer available.')
        if action=='cancel' and (row.owner_id==user.id or manages(user,(row.matchup,fixture(w,row.matchup)['b'])[row.side])):
            c.execute(text("UPDATE coverage SET status='Canceled',handled_by=:u WHERE id=:id"),dict(u=user.id,id=rid))
            return
        if action!='claim' or row.owner_id==user.id or not user.golfer:
            raise HTTPException(403,'You need an admin-linked golfer to claim another member’s request.')
        state=latest(c,w).get((row.matchup,row.pair),{})
        subs=list(state.get('subs',['','']))
        if subs[row.side] or started(state.get('draft')):
            raise HTTPException(409,'The lineup has changed.')
        subs[row.side]=user.golfer
        draft=state.get('draft') or dict(detail=False,gross=['',''],points=['',''],holes=[['','']]*9)
        body=Change(version=state.get('version',0),username=user.username,draft=draft,subs=subs)
        return apply_change(c,user,w,row.matchup,row.pair,body,claim=True)



ADMIN='Admin'
CAP='Captain'
VICE='Vice Captain'
def manages(u,t):
    return bool(u and (u.role==ADMIN or (u.role in (CAP,VICE) and ctx().teams.get(u.golfer)==t)))

def lead_map(c):
    planned={name:CAP for name in ctx().data['captains'].values() if name}
    return planned | {r.linked:r.role for r in c.execute(text("SELECT linked,role FROM scorers WHERE enabled AND role IN ('Captain','Vice Captain')"))}

def weekly_pool(c,w):
    changes=dict(c.execute(text('SELECT team,golfer FROM rotation WHERE week=:w AND season=:s'),dict(w=w,s=ctx().key)).tuples().all())
    return [dict(next(p for p in ctx().schedule[w-1]["rosters"][t] if p['name']==changes.get(t,orig['name'])),team=t,off=True)
            for orig in ctx().schedule[w-1]['pool'] for t in [orig['team']]]

def groups(w,m,pool):
    f=fixture(w,m)
    out={p['name'] for p in pool}
    def active(team):
        return sorted([dict(p,off=False) for p in ctx().schedule[w-1]["rosters"][team] if p['name'] not in out],key=lambda p:p['pairOrder'])
    return [dict(left=a,right=b,time=f['first' if i<2 else 'second'])
            for i,(a,b) in enumerate(zip(active(m),active(f['b'])))]

def rights(u,w,m,states,pool):
    sides=[manages(u,n) for n in (m,fixture(w,m)['b'])]
    score=[]
    for i,g in enumerate(groups(w,m,pool)):
        subs=states.get((m,i),{}).get('subs',['',''])
        score.append(any(sides) or bool(u and u.golfer in [subs[0] or g['left']['name'],subs[1] or g['right']['name']]))
    return dict(manage=sides,score=score) if w not in ctx().finals and not ctx().data['weeks'][w-1].get('cancelled') else dict(manage=[False,False],score=[False]*4)

def log(c,u,action,subject,details):
    c.execute(text('INSERT INTO management_log(who,action,subject,details) VALUES(:u,:a,:t,:d)'),
              dict(u=u.username,a=action,t=subject,d=Jsonb(details)))

def require_admin(c,req):
    u=signed(c,req)
    if u.role!=ADMIN:
        raise HTTPException(403,'Administrator access required.')
    return u

def management_lock(c):
    c.execute(text('SELECT pg_advisory_xact_lock(2027,0)'))

def public_user(r):
    return dict(id=r.id,username=r.username,golfer=r.linked,team=ctx().teams.get(r.linked),role=r.role,enabled=r.enabled)

@router.get('/management')
def users(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        u=signed(c,request)
        t=ctx().teams.get(u.golfer)
        if u.role==ADMIN:
            rows=c.execute(text('SELECT id,username,linked,role,enabled FROM scorers ORDER BY username'))
            logs=c.execute(text('SELECT * FROM management_log ORDER BY id DESC LIMIT 60')).mappings().all()
        elif u.role in (CAP,VICE) and t:
            rows=c.execute(text('SELECT id,username,linked,role,enabled FROM scorers WHERE enabled AND linked=ANY(:members)'),
                           dict(members=[p['name'] for p in ctx().rosters[t]]))
            logs=[]
        else:
            raise HTTPException(403,'Team management access required.')
        return dict(users=[public_user(r) for r in rows],logs=logs,
                    pool=[weekly_pool(c,i+1) for i in range(len(ctx().schedule))])

class RoleEdit(BaseModel):
    golfer:str|None
    role:Literal['Admin','Captain','Vice Captain','Member']
    enabled:bool

@router.put('/management/users/{uid}')
def change_role(uid:int,body:RoleEdit,request:Request):
    write_check(request)
    with transaction(request) as c:
        management_lock(c)
        u=require_admin(c,request)
        target=c.execute(text('SELECT id,username,linked,role,enabled FROM scorers WHERE id=:id FOR UPDATE'),dict(id=uid)).first()
        if not target:
            raise HTTPException(404,'Unknown user.')
        if body.golfer is not None and body.golfer not in ctx().teams:
            raise HTTPException(422,'Select a valid golfer.')
        if body.role in (CAP,VICE) and not body.golfer:
            raise HTTPException(422,'Team officers need a linked golfer.')
        if uid==u.id and (not body.enabled or body.role!=ADMIN):
            raise HTTPException(409,'Another administrator must change your admin access.')
        for r in c.execute(text('SELECT id,linked,role,enabled FROM scorers WHERE id<>:id'),dict(id=uid)):
            if body.golfer and r.linked==body.golfer:
                raise HTTPException(409,'That golfer is already linked.')
            if body.enabled and r.enabled and body.role in (CAP,VICE) and r.role==body.role and ctx().teams.get(r.linked)==ctx().teams[body.golfer]:
                raise HTTPException(409,'This team already has a '+body.role+'. Change the current assignment first.')
        captains=dict(ctx().data['captains'])
        if target.linked and target.role==CAP:
            captains={k:n for k,n in captains.items() if n!=target.linked}
        if body.enabled and body.role==CAP:
            captains[str(ctx().teams[body.golfer])]=body.golfer
        elif body.enabled and body.role!=ADMIN and body.golfer in captains.values() and body.golfer:
            raise HTTPException(409,'This golfer is the designated captain. Assign Captain or change the team first.')
        if captains!=ctx().data['captains']:
            c.execute(text("""UPDATE seasons SET definition=jsonb_set(definition,'{captains}',:caps), revision=revision+1
                WHERE key=:s"""),dict(s=ctx().key,caps=Jsonb(captains)))
        c.execute(text('UPDATE scorers SET mail_opt=CASE WHEN linked IS DISTINCT FROM :golfer THEN false ELSE mail_opt END,email_code=NULL,linked=:golfer,role=:role,enabled=:enabled WHERE id=:uid'),dict(uid=uid,**body.model_dump()))
        if not body.enabled:
            c.execute(text('DELETE FROM scorer_sessions WHERE scorer=:id'),dict(id=uid))
        log(c,u,'Account updated',target.username,dict(before=public_user(target),after=body.model_dump()))

@router.post('/management/create')
def create_account(body:Credentials,request:Request):
    write_check(request)
    with auth_lock,db.begin() as c:
        u=require_admin(c,request)
        name=body.username.lower()
        created=c.scalar(text('INSERT INTO scorers(username,password_hash) VALUES(:n,:p) ON CONFLICT DO NOTHING RETURNING id'),
                         dict(n=name,p=hasher.hash(body.password)))
        if not created:
            raise HTTPException(409,'Username already taken.')
        log(c,u,'Account created',name,{})
        return created

class Delegate(BaseModel):
    uid:int|None

@router.post('/management/vice')
def delegate(body:Delegate,request:Request):
    write_check(request)
    with transaction(request) as c:
        management_lock(c)
        u=signed(c,request)
        if u.role!=CAP:
            raise HTTPException(403,'Only the team captain can delegate.')
        t=ctx().teams[u.golfer]
        members=[p['name'] for p in ctx().rosters[t]]
        if body.uid is not None:
            candidate=c.scalar(text("SELECT linked FROM scorers WHERE id=:id AND enabled AND role IN ('Member','Vice Captain') AND linked=ANY(:members)"),
                               dict(id=body.uid,members=members))
            if not candidate:
                raise HTTPException(403,'Select an active teammate.')
        c.execute(text("UPDATE scorers SET role='Member' WHERE role='Vice Captain' AND linked=ANY(:members)"),dict(members=members))
        if body.uid is not None:
            c.execute(text("UPDATE scorers SET role='Vice Captain' WHERE id=:id"),dict(id=body.uid))
        log(c,u,'Vice captain','Team '+str(t),dict(golfer=candidate if body.uid is not None else None))

class Rotation(BaseModel):
    golfer:str

@router.put('/management/rotation/{w}/{team}')
def rotate(w:int,team:int,body:Rotation,request:Request):
    write_check(request)
    with transaction(request) as c:
        rotate_one(c,w,team,body,signed(c,request))

def rotate_one(c,w,team,body,u):
        if not 1<=w<=len(ctx().schedule) or ctx().teams.get(body.golfer)!=team: raise HTTPException(400,'Invalid week or golfer.')
        seasons.editable(w)
        if not manages(u,team):
            raise HTTPException(403,'Not your team.')
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        m=next(f['a'] for f in ctx().schedule[w-1]['matches'].values() if team in (f['a'],f['b']))
        states=latest(c,w)
        old=next(p['name'] for p in weekly_pool(c,w) if p['team']==team)
        if old==body.golfer:
            return
        if any(k[0]==m or old in r['subs'] for k,r in states.items()) or c.scalar(text(
            "SELECT 1 FROM coverage WHERE season=:s AND week=:w AND matchup=:m AND status='Open'"),dict(s=ctx().key,w=w,m=m)):
            raise HTTPException(409,'Rotation locked by saved match history, an active sub assignment or an open request.')
        c.execute(text("""INSERT INTO rotation VALUES(:s,:w,:t,:g) ON CONFLICT(season,week,team)
            DO UPDATE SET golfer=excluded.golfer"""),dict(s=ctx().key,w=w,t=team,g=body.golfer))
        log(c,u,'Rotation','Team '+str(team),dict(week=w,off=body.golfer,previous=old))

@router.get('/info')
def info():
    return dict(minimum=minimum)

@router.get('/directory/{w}')
def directory(w:int,request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        signed(c,request)
        if not 1<=w<=len(ctx().schedule): raise HTTPException(404)
        return dict(pool=weekly_pool(c,w),leaders=lead_map(c))

from contextlib import contextmanager
import seasons
from seasons import ctx

@contextmanager
def transaction(request):
    with db.begin() as c:
        write=getattr(request,'method','GET') not in ('GET','HEAD')
        if write:
            management_lock(c)
        else:
            c.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'))
        runtime=seasons.load(c)
        if write and (request.headers.get('x-season',runtime.key)!=runtime.key or
                      request.headers.get('x-revision',str(runtime.revision))!=str(runtime.revision)):
            raise HTTPException(409,'Season settings changed. Refresh the page before saving.')
        token=seasons.context.set(runtime)
        try:
            yield c
        finally:
            seasons.context.reset(token)

@router.get('/league')
def league(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        signed(c,request)
        d=ctx().data
        d['notices']=c.execute(text('SELECT title,message,urgent,created FROM notices WHERE visible ORDER BY urgent DESC,id DESC LIMIT 20')).mappings().all()
        for i,w in enumerate(d['weeks'],1):
            w['off']=[p['name'] for p in weekly_pool(c,i)]
        return d


def capture_pairs(c):
    """A saved card or substitution keeps its pair slots. Pending requests follow names."""
    for w,m in c.execute(text('SELECT DISTINCT week,matchup FROM league_edits WHERE season=:s'),dict(s=ctx().key)):
        c.execute(text("INSERT INTO match_order VALUES (:s,:w,:m,:o) ON CONFLICT DO NOTHING"),
                  dict(s=ctx().key,w=w,m=m,o=Jsonb(ctx().data['weeks'][w-1]['handicaps'])))
    for r in c.execute(text("SELECT * FROM coverage WHERE season=:s AND status='Open' AND player IS NULL"),dict(s=ctx().key)):
        name=groups(r.week,r.matchup,weekly_pool(c,r.week))[r.pair][('left','right')[r.side]]['name']
        c.execute(text('UPDATE coverage SET player=:n WHERE id=:i'),dict(n=name,i=r.id))


def realign_requests(c):
    pending=c.execute(text("SELECT * FROM coverage WHERE season=:s AND status='Open'"),dict(s=ctx().key)).all()
    if not pending:return
    token=seasons.context.set(seasons.load(c))
    try:
        # Move off the unique index slots temporarily to allow two golfers to swap.
        c.execute(text("UPDATE coverage SET pair=pair+4 WHERE season=:s AND status='Open'"),dict(s=ctx().key))
        for r in pending:
            lineup=groups(r.week,r.matchup,weekly_pool(c,r.week))
            slot=next((i for i,g in enumerate(lineup) if g[('left','right')[r.side]]['name']==r.player),None)
            if slot is None:raise HTTPException(409,'Resolve the open sub request for '+r.player+' first.')
            c.execute(text("UPDATE coverage SET pair=:p WHERE id=:i"),dict(p=slot,i=r.id))
    finally:
        seasons.context.reset(token)


class TeeChoice(BaseModel):
    golfer:str
    forward:StrictBool

@router.put('/tees')
def choose_tees(body:TeeChoice,request:Request):
    write_check(request)
    with transaction(request) as c:
        u=signed(c,request)
        team=ctx().teams.get(body.golfer)
        if not team or (body.golfer!=u.golfer and not manages(u,team)):
            raise HTTPException(403,'You cannot change this golfer’s tees.')
        if not c.scalar(text("""UPDATE golfers SET use_forward=:v
                WHERE name=:n AND forward_eligible RETURNING id"""),dict(v=body.forward,n=body.golfer)):
            raise HTTPException(409,'An admin must confirm forward tee eligibility first.')
        log(c,u,'Tee choice',body.golfer,dict(forward=body.forward))
        return dict(saved=True)


@router.get('/lineups/{team}')
def lineups(team:int,request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with transaction(request) as c:
        u=signed(c,request)
        if team not in ctx().rosters:raise HTTPException(404,'Team not found.')
        manage=manages(u,team)
        golfers=[p['name'] for p in ctx().rosters[team]]
        eligible=[dict(name=r.name,forward=r.use_forward) for r in c.execute(text(
            'SELECT name,use_forward FROM golfers WHERE name=ANY(:names) AND forward_eligible ORDER BY name'),
            dict(names=golfers))] if manage else []
        requests=c.execute(text("SELECT id,week,matchup,pair,side FROM coverage WHERE season=:s AND status='Open'"),
                           dict(s=ctx().key)).all()
        plans=[]
        for w,week in enumerate(ctx().data['weeks'],1):
            m=next(x for x in week['matches'] if team in (x['a'],x['b']))
            a=m['a']
            pool=weekly_pool(c,w)
            off={p['team']:p['name'] for p in pool}
            states=latest(c,w)
            active=[r for r in requests if r.week==w and r.matchup==a]
            reason=''
            if week.get('cancelled'):reason='Canceled'
            elif week['final']:reason='Final'
            elif any(k[0]==a for k in states):reason='Saved match activity'
            elif any(off[team] in s['subs'] for s in states.values()):reason='Off golfer is subbing'
            elif active:reason='Open sub request'
            pairs=[]
            for i in range(4):
                state=states.get((a,i),{})
                subs=state.get('subs',['',''])
                pairs.append(dict(started=bool(started(state.get('draft'))),
                    subs=[next((p for p in pool if p['name']==n),None) for n in subs],
                    requests=[next((r.id for r in active if r.pair==i and r.side==j),None) for j in (0,1)]))
            plans.append(dict(match=m,off=off[team],opponentOff=off[m['b'] if team==a else a],
                reason=reason,pairs=pairs,rosters=[ctx().schedule[w-1]['rosters'][t] for t in (a,m['b'])]))
        return dict(manage=manage,eligible=eligible,plans=plans)


class RotationChange(Rotation):
    week:int
    previous:str

@router.put('/lineups/{team}')
def save_lineups(team:int,changes:list[RotationChange],request:Request):
    write_check(request)
    with transaction(request) as c:
        u=signed(c,request)
        if team not in ctx().rosters or not manages(u,team):raise HTTPException(403,'Not your team.')
        if not changes or len(changes)!=len({r.week for r in changes}):
            raise HTTPException(422,'Select distinct weeks.')
        for r in changes:
            if not 1<=r.week<=len(ctx().schedule):raise HTTPException(422,'Invalid week.')
            old=next(p['name'] for p in weekly_pool(c,r.week) if p['team']==team)
            if old!=r.previous:raise HTTPException(409,f'Week {r.week} changed. Reload to review the new lineup.')
            try:
                rotate_one(c,r.week,team,r,u)
            except HTTPException as e:
                raise HTTPException(e.status_code,f'Week {r.week}: {e.detail}') from e
        return dict(saved=len(changes))

