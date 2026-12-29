import main, shared as s, secrets
from types import SimpleNamespace
from contextlib import contextmanager
from sqlalchemy import text
from fastapi import HTTPException,Response
def reject(fn,status=403):
    try:fn()
    except HTTPException as e:
        assert e.status_code==status,e
    else:raise AssertionError('not blocked')
with main.db.connect() as c:
    # Shadow league tables for this connection only. No changes to real assignments.
    for table in ('scorers','scorer_sessions','league_edits','rotation','coverage','management_log'):
        c.execute(text(f'CREATE TEMP TABLE {table} (LIKE {table} INCLUDING ALL) ON COMMIT DROP'))
    @contextmanager
    def begin():
        yield c
    s.db=SimpleNamespace(begin=begin)
    s.seasons.context.set(s.seasons.load(c))
    def register():
        n='qa'+secrets.token_hex(6)
        key=secrets.token_hex(32)
        uid=c.scalar(text("insert into scorers(username,password_hash) values (:n,'!') returning id"),dict(n=n))
        c.execute(text('insert into scorer_sessions(digest,scorer) values(:d,:u)'),dict(d=s.digest(key),u=uid))
        return SimpleNamespace(method='POST',cookies={s.cookie:key},headers={'x-league':'1'},uid=uid,name=n)
    adm,cap,v,mem,other=[register() for _ in range(5)]
    c.execute(text("update scorers set role='Admin' where id=:i"),dict(i=adm.uid))
    def assign(u,g,role='Member',enabled=True):
        s.change_role(u.uid,s.RoleEdit(golfer=g,role=role,enabled=enabled),adm)
    assign(cap,'Scott Lane','Captain')
    assign(v,'Pat Davis')
    assign(mem,'Jordan Bell')
    assign(other,'Alex Stone')
    reject(lambda:assign(other,'Pat Davis'),409)
    reject(lambda:s.delegate(s.Delegate(uid=other.uid),cap))
    s.delegate(s.Delegate(uid=v.uid),cap)
    assert s.me(v,Response())['role']=='Vice Captain'
    reject(lambda:s.delegate(s.Delegate(uid=mem.uid),v))
    assert len(s.users(cap,Response())['users'])==3
    reject(lambda:s.users(mem,Response()))
    assert len(s.users(adm,Response())['users'])>=5
    reject(lambda:s.rotate(1,4,s.Rotation(golfer='Alex Stone'),cap))
    assert s.lineups(7,mem,Response())['manage'] is False
    assert not s.lineups(4,v,Response())['manage']
    assert s.lineups(7,cap,Response())['manage']
    r=s.RotationChange(week=1,previous='Morgan Dale',golfer='Pat Davis')
    reject(lambda:s.save_lineups(7,[r],mem))
    reject(lambda:s.save_lineups(7,[r],other))
    s.save_lineups(7,[r],v)
    pair=s.game(1,7,cap,Response())['groups'][0]
    assert (pair['left']['flight'],pair['right']['flight'])==('B','A')
    reject(lambda:s.save_lineups(7,[r],cap),409)
    tee=s.TeeChoice(golfer='Scott Lane',forward=True)
    reject(lambda:s.choose_tees(tee,cap),409)
    c.execute(text("UPDATE golfers SET forward_eligible=true WHERE name='Scott Lane'"))
    reject(lambda:s.choose_tees(tee,other))
    s.choose_tees(tee,v)
    assert s.game(1,7,cap,Response())['groups'][0]['left']['forward']
    assert s.me(cap,Response())['forward']
    s.rotate(1,7,s.Rotation(golfer='Morgan Dale'),v)
    s.rotate(1,7,s.Rotation(golfer='Lee Palmer'),v)
    pool=s.weekly_pool(c,1)
    rights=s.rights(s.actor(c,mem),1,7,{},pool)
    assert sum(rights['score'])==1
    assert all(s.rights(s.actor(c,v),1,7,{},pool)['score'])
    def change(i):
        group=s.groups(1,7,pool)[i]
        return s.edit(1,7,i,s.Change(username=mem.name,players=(group['left']['name'],group['right']['name']),subs=['',''],version=0,draft=dict(detail=False,gross=['42','45'],points=['10','8'],holes=[['','']]*9)),mem)
    reject(lambda:change(rights['score'].index(False)))
    p=s.groups(1,7,pool)[0]['left']['name']
    opening=s.Opening(matchup=7,pair=0,side=0,player=p)
    reject(lambda:s.post_opening(1,opening,other))
    reject(lambda:s.post_opening(1,opening,mem))
    rid=s.post_opening(1,opening,v)
    assert s.lineups(7,cap,Response())['plans'][0]['pairs'][0]['requests'][0]==rid
    # Handicap changes move an unfilled request along with the original golfer.
    c.execute(text("INSERT INTO imported_rounds SELECT id,d,72,'Test','7' FROM golfers CROSS JOIN (VALUES (date '2025-06-02'),(date '2025-06-09'),(date '2025-06-16')) days(d) WHERE name=:n"),dict(n=p))
    s.realign_requests(c)
    assert s.game(1,7,v,Response())['groups'][3]['left']['name']==p
    assert s.lineups(7,cap,Response())['plans'][0]['pairs'][3]['requests'][0]==rid
    reject(lambda:s.respond(1,rid,'cancel',other))
    s.respond(1,rid,'cancel',cap)
    rights=s.game(1,7,mem,Response())['rights']
    s.seasons.context.set(s.seasons.load(c))
    change(rights['score'].index(True))
    reject(lambda:s.rotate(1,7,s.Rotation(golfer='Jordan Bell'),cap),409)
    assign(mem,'Jordan Bell',enabled=False)
    assert s.actor(c,mem) is None
    c.rollback()
    print('Admin, links, delegation, rotation, scoring scopes and revocation passed. Rolled back.')

