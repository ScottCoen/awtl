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

with open("schedule.json", encoding="utf8") as source:
    schedule = json.load(source)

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
CREATE UNIQUE INDEX IF NOT EXISTS open_slot ON coverage(season,week,matchup,pair,side) WHERE status='Open'

"""
season = 'preview-2027'

def install(engine):
    global db
    db = engine
    with db.begin() as conn:
        for statement in schema.split(';'):
            conn.execute(text(statement))

def digest(token):
    return sha256(token.encode()).hexdigest()

def actor(c, req):
    return c.execute(text("""SELECT u.id,u.username,u.golfer FROM scorer_sessions s
        JOIN scorers u ON u.id=s.scorer WHERE digest=:key AND expires>now()"""),
        dict(key=digest(req.cookies.get(cookie,'')))).first()

def write_check(req):
    if req.headers.get('x-league') != '1':
        raise HTTPException(403, 'Use the league website.')

class Credentials(BaseModel):
    code: str = Field(default='',max_length=128)
    username: str = Field(pattern=r'^[a-zA-Z0-9_.-]{3,32}$')
    password: str = Field(min_length=12,max_length=128)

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
            uid=c.scalar(text("""UPDATE scorers SET recovery=NULL,password_hash=:pw
                WHERE username=:name AND recovery=:code RETURNING id"""),
                dict(name=name,pw=hasher.hash(body.password),code=digest(body.code.strip())))
            if not uid:
                raise HTTPException(400,'Check the username and unused recovery code.')
            c.execute(text('DELETE FROM scorer_sessions WHERE scorer=:uid'),dict(uid=uid))

        elif action=='login':
            row=c.execute(text('SELECT * FROM scorers WHERE username=:name'),dict(name=name)).first()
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
    with db.begin() as c:
        c.execute(text('DELETE FROM scorer_sessions WHERE digest=:key'),dict(key=digest(request.cookies.get(cookie,''))))
    response.delete_cookie(cookie,secure=True)

def fixture(w,m):
    if not 1<=w<=len(schedule) or str(m) not in schedule[w-1]['matches']:
        raise HTTPException(404,'Unknown matchup.')
    return schedule[w-1]['matches'][str(m)]

def latest(c,w):
    rows=c.execute(text("""SELECT DISTINCT ON (matchup,pair) matchup,pair,id,after_state
        FROM league_edits WHERE season=:s AND week=:w ORDER BY matchup,pair,id DESC"""),dict(s=season,w=w))
    return {(r.matchup,r.pair):dict(version=r.id,**r.after_state) for r in rows}

def options(w,m,states):
    opponent=fixture(w,m)['b']
    used={name for state in states.values() for name in state['subs']}
    return [p for p in schedule[w-1]['pool'] if p['team'] not in (m,opponent) and p['name'] not in used]

@router.get('/games/{w}/{m}')
def game(w:int,m:int,request:Request,response:Response):
    fixture(w,m)
    response.headers['Cache-Control']='no-store'
    with db.begin() as c:
        c.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'))
        user=actor(c,request)
        states=latest(c,w)
        pairs=[states.get((m,i),dict(version=0,subs=['',''],draft=None)) for i in range(4)]
        history=[]
        if user:
            history=c.execute(text("""SELECT e.id,e.recorded,e.pair,u.username,e.before_state,e.after_state
                FROM league_edits e JOIN scorers u ON u.id=e.actor
                WHERE season=:s AND week=:w AND matchup=:m ORDER BY e.id DESC"""),
                dict(s=season,w=w,m=m)).mappings().all()
        else:
            for p in pairs:
                p['draft']=None
        return dict(username=user.username if user else None,pairs=pairs,history=history,
                    pool=schedule[w-1]['pool'],available=options(w,m,states) if user else [])

class Draft(BaseModel):
    detail:StrictBool
    gross:tuple[str,str]
    points:tuple[str,str]
    holes:list[tuple[str,str]]=Field(min_length=9,max_length=9)

class Change(BaseModel):
    version:int
    username:str
    draft:Draft
    subs:tuple[str,str]

def validate(d):
    def good(x,lo,hi):
        return x=='' or (len(x)<=2 and x.isascii() and x.isdigit() and lo<=int(x)<=hi)
    if not (all(good(x,9,90) for x in d.gross)
            and all(x=='P' or good(x,1,10) for row in d.holes for x in row)
            and (d.points==('','') or (all(x and good(x,0,18) for x in d.points) and sum(map(int,d.points))==18))):
        raise HTTPException(422,'Check gross scores (9–90) and hole points (0–18).')

def started(d):
    return d and any(d['gross']+d['points']+[v for row in d['holes'] for v in row])

@router.put('/games/{w}/{m}/{pair}')
def edit(w:int,m:int,pair:int,body:Change,request:Request):
    write_check(request)
    fixture(w,m)
    if not 0<=pair<4:
        raise HTTPException(404)
    validate(body.draft)
    with db.begin() as c:
        user=actor(c,request)
        if not user or user.username!=body.username:
            raise HTTPException(401,'Sign in again before saving.')
        return apply_change(c,user,w,m,pair,body)

def apply_change(c,user,w,m,pair,body):

    # Serialize weekly writes so a sub cannot be booked into two different matches.
    c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
    states=latest(c,w)
    current=states.get((m,pair),{})
    if current.get('version',0)!=body.version:
        raise HTTPException(409,'Another scorer changed this pair. Review the latest entry.')
    previous=current.get('subs',['',''])
    after=body.model_dump(mode='json',include={'draft','subs'})
    if previous!=after['subs']:
        if started(current.get('draft')) or started(after['draft']):
            raise HTTPException(409,'Save an empty scorecard before changing players.')
        allowed={p['name'] for p in options(w,m,states)}
        picked=[n for n in body.subs if n]
        if len(set(picked))!=len(picked) or any(n and n!=previous[i] and n not in allowed for i,n in enumerate(body.subs)):
            raise HTTPException(409,'That substitute is unavailable. Refresh and choose another.')
    for side,name in enumerate(after['subs']):
        if name!=previous[side] or started(after['draft']):
            c.execute(text("""UPDATE coverage SET status=:status,substitute=:sub,handled_by=:actor
                 WHERE season=:s AND week=:w AND matchup=:m AND pair=:i AND side=:side AND status='Open'"""),
                 dict(status='Filled' if name else 'Closed',sub=name or None,actor=user.id,s=season,w=w,m=m,i=pair,side=side))
        if name!=previous[side] and previous[side]:
            c.execute(text("""UPDATE coverage SET status='Replaced' WHERE season=:s AND week=:w AND matchup=:m
                AND pair=:i AND side=:side AND status='Filled'"""),dict(s=season,w=w,m=m,i=pair,side=side))
    return c.scalar(text("""INSERT INTO league_edits(season,week,matchup,pair,actor,before_state,after_state)
        VALUES(:s,:w,:m,:i,:a,:old,:new) RETURNING id"""),dict(s=season,w=w,m=m,i=pair,a=user.id,
        old=Jsonb(current) if current else None,new=Jsonb(after)))


def signed(c,request):
    user=actor(c,request)
    if not user:
        raise HTTPException(401,'Please sign in again.')
    return user

@router.get('/me')
def me(request:Request,response:Response):
    response.headers['Cache-Control']='no-store'
    with db.begin() as c:
        u=actor(c,request)
        return dict(username=u.username,golfer=u.golfer) if u else None

class Profile(BaseModel):
    golfer:str

@router.post('/profile')
def profile(body:Profile,request:Request):
    write_check(request)
    with db.begin() as c:
        u=signed(c,request)
        if body.golfer and body.golfer not in {p['name'] for p in schedule[0]['pool']} | {
            g[k]['name'] for f in schedule[0]['matches'].values() for g in f['groups'] for k in ('left','right')}:
            raise HTTPException(400,'Choose a sample golfer.')
        c.execute(text('UPDATE scorers SET golfer=:g WHERE id=:id'),dict(g=body.golfer or None,id=u.id))

class Security(BaseModel):
    current:str=Field(max_length=128)
    password:str|None=Field(default=None,min_length=12,max_length=128)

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
        c.execute(text('UPDATE scorers SET recovery=:code WHERE id=:id'),dict(code=digest(code),id=u.id))
        return dict(recovery=code)

@router.get('/week/{w}')
def weekly(w:int,request:Request,response:Response):
    if not 1<=w<=len(schedule):
        raise HTTPException(404)
    response.headers['Cache-Control']='no-store'
    with db.begin() as c:
        c.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'))
        user=signed(c,request)
        states=latest(c,w)
        board=c.execute(text("""SELECT r.id,r.matchup,r.pair,r.side,r.note,r.status,r.substitute,
            u.username AS author FROM coverage r JOIN scorers u ON u.id=r.owner_id
            WHERE season=:s AND week=:w ORDER BY r.id DESC"""),dict(s=season,w=w)).mappings().all()
        games={}
        for key in schedule[w-1]['matches']:
            m=int(key)
            games[key]=dict(pool=schedule[w-1]['pool'],available=options(w,m,states),
                pairs=[states.get((m,i),dict(version=0,subs=['',''],draft=None)) for i in range(4)])
        return dict(games=games,board=board,username=user.username,golfer=user.golfer)

class Opening(BaseModel):
    matchup:int
    pair:int=Field(ge=0,le=3)
    side:int=Field(ge=0,le=1)
    note:str=Field(default='',max_length=240)

@router.post('/week/{w}/open')
def post_opening(w:int,body:Opening,request:Request):
    write_check(request)
    m=body.matchup
    fixture(w,m)
    with db.begin() as c:
        user=signed(c,request)
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        current=latest(c,w).get((m,body.pair),{})
        if current.get('subs',['',''])[body.side] or started(current.get('draft')):
            raise HTTPException(409,'This slot is filled or scoring has started.')
        posted=c.scalar(text("""INSERT INTO coverage(season,week,matchup,pair,side,note,owner_id)
              VALUES(:s,:w,:matchup,:pair,:side,:note,:u) ON CONFLICT DO NOTHING RETURNING id"""),
              dict(s=season,w=w,u=user.id,**body.model_dump()))
        if not posted:
            raise HTTPException(409,'There is already an open request for this player.')
        return posted

@router.post('/week/{w}/requests/{rid}/{action}')
def respond(w:int,rid:int,action:str,request:Request):
    write_check(request)
    with db.begin() as c:
        user=signed(c,request)
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        row=c.execute(text("""SELECT * FROM coverage WHERE id=:id AND week=:w AND season=:s AND status='Open'
                         FOR UPDATE"""),dict(id=rid,w=w,s=season)).first()
        if not row:
            raise HTTPException(409,'This opening is no longer available.')
        if action=='cancel' and row.owner_id==user.id:
            c.execute(text("UPDATE coverage SET status='Canceled',handled_by=:u WHERE id=:id"),dict(u=user.id,id=rid))
            return
        if action!='claim' or row.owner_id==user.id or not user.golfer:
            raise HTTPException(403,'Choose a golfer in My account and claim another scorer’s request.')
        state=latest(c,w).get((row.matchup,row.pair),{})
        subs=list(state.get('subs',['','']))
        if subs[row.side] or started(state.get('draft')):
            raise HTTPException(409,'The lineup has changed.')
        subs[row.side]=user.golfer
        draft=state.get('draft') or dict(detail=False,gross=['',''],points=['',''],holes=[['','']]*9)
        body=Change(version=state.get('version',0),username=user.username,draft=draft,subs=subs)
        return apply_change(c,user,w,row.matchup,row.pair,body)
