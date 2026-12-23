"""Integration test for a disposable schema. Never run on a member season."""
import main, shared as s, office, secrets, copy
from sqlalchemy import text
from types import SimpleNamespace
from fastapi import Response,HTTPException
from seasons import ctx
with main.db.begin() as c:
    assert c.scalar(text("select current_schema()")) .startswith("wtl_qa_")
    assert c.scalar(text("select count(*) from golfers"))==60
    uid=c.scalar(text("insert into scorers(username,password_hash,role) values ('office_test','!','Admin') returning id"))
    token=secrets.token_hex(24)
    c.execute(text("insert into scorer_sessions(digest,scorer) values(:d,:u)"),dict(d=s.digest(token),u=uid))
req=SimpleNamespace(method='POST',cookies={s.cookie:token},headers={'x-league':'1'})
def act(action,**kwargs):
    return office.manage(action,kwargs,req)
def league():
    return s.league(req,Response())
def blocked(fn):
    try:fn()
    except HTTPException:return
    raise AssertionError('Expected conflict')
assert len(league()['weeks'])==3
assert len(s.users(req,Response())['pool'])==3
assert len(s.weekly(1,req,Response())['games'])==6
item=office.office(req,Response())['seasons'][0]
draft=copy.deepcopy(item['definition'])
draft.update(year=2028,title='Copy')
for w in draft['weeks']:w['date']='2028'+w['date'][4:]
k=act('season',definition=draft)['key']
draft['teams'][0][0]['approved']=False
blocked(lambda:act('season',key=k,definition=draft,revision=1,publish=True))
draft['teams'][0][0]['approved']=True
act('golfer',name='Test Directory',estimate=5,email='')
act('announce',title='Test',message='Review',urgent=True)
assert len(league()['notices'])==1
act('import',rows=[dict(name='Eli Park',date='2026-05-01',gross='41')],commit=True)
blocked(lambda:act('finalize',week=1))
for w in (1,2,3):
    for m in league()['weeks'][w-1]['matches']:
        a=m['a']
        game=s.game(w,a,req,Response())
        for i,p in enumerate(game['groups']):
            d=dict(detail=i==0,gross=['45','46'],points=['10','8'],holes=[['4','5']]*9)
            if w==2 and a==1:d['exception']=['weather','absent0','late1','normal'][i]
            body=s.Change(version=0,username='office_test',subs=['',''],players=[p['left']['name'],p['right']['name']],draft=d)
            s.edit(w,a,i,body,req)
    act('finalize',week=w)
    blocked(lambda:s.edit(w,a,i,body,req))
    assert sum(r['points'] for r in league()['standings'])==480*w
    print('Finalized',w)
d=league()
top=[r['team'] for r in d['standings'][:4]]
gross={p['name']:42 for t in top for p in d['teams'][t-1]}
for winner in top:
    try:
        act('championship',teams=top,gross=gross,course='Door Creek',date='2027-06-01',decision='Test coin flip',winner=winner)
        break
    except HTTPException as e:
        if 'winner among' not in e.detail:raise
assert sum(t['points'] for t in league()['championship']['teams'])==50
act('reopen',week=3,reason='Check recalculation')
assert league()['championship'] is None
act('finalize',week=3)
act('season',key=k,revision=1,definition=draft,publish=True)
assert league()['key']==k and len(league()['weeks'][0]['handicaps'])>0
assert len(office.reports(req,Response())['seasons'])==2
print('Draft validation, directory, import, 72 pairs, weekly locks, championship, reopen, archive and handicap carryover passed.')
