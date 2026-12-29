import ctypes
from pathlib import Path
from statistics import median
from timeit import repeat
import numpy as np
from ranking import normalize, rank

lib = ctypes.CDLL(str(Path(__file__).with_name("rank.so").resolve()))
size = ctypes.c_size_t
array = np.ctypeslib.ndpointer(dtype=np.float64, flags="C_CONTIGUOUS")
lib.scores.argtypes = [array, size, size, size, array]
lib.scores.restype = None


def native(rows, query):
    out = np.empty(len(rows))
    lib.scores(rows, *rows.shape, query, out)
    return out


rows = normalize(np.random.default_rng(42).standard_normal((4096, 512)))
for query in (0, 71, 4095):
    np.testing.assert_allclose(native(rows, query), rows @ rows[query], atol=1e-12)
    assert [i for i, _ in rank(rows, query, 10)] == [i for i, _ in rank(rows, query, 10, native)]
for name, scorer in [("NumPy", None), ("C++", native)]:
    times = repeat(lambda: rank(rows, 71, 10, scorer), number=10, repeat=7)
    print(name, round(median(times) * 100, 3), "ms/query")
