import unittest
from ranking import normalize, rank


class CosineTest(unittest.TestCase):
    def test_scale_ties_opposites_and_self(self):
        vectors = normalize([[3, 0], [0, 2], [-1, 0], [9, 0], [0, -4]])
        self.assertEqual(rank(vectors, 0, 8), [(3, 1), (1, 0), (4, 0), (2, -1)])
        self.assertEqual(rank(vectors, 0, 1), [(3, 1)])

    def test_invalid(self):
        for rows in ([[0]], [[float("inf")]], [[float("nan")]], [[]], [1]):
            with self.assertRaises(ValueError):
                normalize(rows)
