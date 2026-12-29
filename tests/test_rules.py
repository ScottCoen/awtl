from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"backend"))
from rules import team_name, championship, handicap, playing, score

class TestRules(unittest.TestCase):
    def test_team_names(self):
        c={'1':'Terry Smith','2':'Maya Clark','3':'Alex Smith','4':'Tony Smith'}
        self.assertEqual(team_name(2,c),'Team Clark')
        self.assertEqual(team_name(5,c),'Team 5')
        self.assertEqual(team_name(1,c),'Team T. Smith (#1)')
        self.assertEqual(team_name(3,c),'Team A. Smith')

    def test_flights(self):
        teams=[[dict(name=f"{t}{f}",full=t+0.5) for f in range(5)] for t in range(4)]
        for nets,expected in [([35,36,36,38],[4,2.5,2.5,1]),([34,34,34,37],[3,3,3,1]),([36]*4,[2.5]*4)]:
            gross={p["name"]:nets[t]+t+1 for t,row in enumerate(teams) for p in row}
            result=championship(dict(teams=teams),[1,2,3,4],gross,{})
            self.assertEqual(sum(t["points"] for t in result["teams"]),50)
            self.assertEqual(len(result["flights"]),5)
            for flight in result["flights"]:
                self.assertEqual([p["points"] for p in flight],expected)

    def test_rolling(self):
        rules=dict(base=36,percent=96)
        self.assertIsNone(handicap([41,45],rules))
        self.assertEqual(handicap([41,43,58],rules),5.76)
        self.assertEqual(handicap([82,39,40,41,42,43,44,45,71],rules),6.24)
        self.assertEqual(playing(10.5),11)

    def test_outcomes(self):
        players=[dict(name=n,full=5,hcp=5) for n in "AB"]
        card=dict(rank=list(range(1,19)),par=[4]*18)
        def match(case):
            d=dict(detail=False,gross=["37","44"],points=["9","9"],exception=case)
            return score(d,players,card,"Back")
        for kind,pts in [("weather",10),("absent1",17),("late0",9),("late1",11),("normal",11)]:
            a,b=match(kind)
            self.assertEqual((a["points"],b["points"]),(pts,20-pts))
        self.assertIsNone(match("absent1")[1]["gross"])

if __name__=="__main__":
    unittest.main()
