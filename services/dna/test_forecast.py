from unittest import TestCase
from forecast import Observation,construct,backtest,predict


class SyntheticForecastTests(TestCase):
    def test_gaps_and_low_coverage(self):
        values=construct([Observation(4000,0,40,5),Observation(4002,.2,40,4),Observation(4003,None,50,7)])
        self.assertEqual(values,[0,None,None,None])
        self.assertIsNone(backtest(values,'seasonal-naive'))
        self.assertIsNone(backtest([.5]*19,'simple-exponential'))
        self.assertIsNone(backtest([.5]*20+[None],'simple-exponential'))
        with self.assertRaises(ValueError):construct([Observation(1,0,40,6)]*2)

    def test_seasonality_and_intervals(self):
        synthetic=[0,.75]*16
        for h in range(1,5):
            r=backtest(synthetic,'seasonal-naive',h)
            self.assertEqual((r['mae'],r['rmse'],r['intervalCoverage']),(0,0,1))
            self.assertEqual(r['estimate'],synthetic[(h-1)%2])
            self.assertGreater(backtest(synthetic,'simple-exponential',h)['mae'],0)

    def test_no_future_leakage(self):
        x=[.1,.8,.4,.3]*8
        a,b=[backtest(s,'simple-exponential',3)['folds'] for s in [x,x[:17]+[.99]*15]]
        for u,v in zip(a,b):
            if u['origin']<=17:
                self.assertEqual((u['estimate'],u['radius']),(v['estimate'],v['radius']))
        self.assertAlmostEqual(predict([0,1],'simple-exponential',1),.3)
