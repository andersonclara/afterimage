"""Exact cosine reference. Ties retain ascending archive ID order."""
import numpy as np


def normalize(rows):
    matrix = np.asarray(rows, dtype=np.float64)
    if matrix.ndim != 2 or not matrix.shape[1] or not np.isfinite(matrix).all():
        raise ValueError("Expected finite vectors")
    lengths = np.linalg.norm(matrix, axis=1, keepdims=True)
    if not np.isfinite(lengths).all() or (lengths == 0).any():
        raise ValueError("Invalid vector norm")
    return np.ascontiguousarray(matrix / lengths)


def topk(scores, limit):
    """Partial selection with deterministic ascending-index tie breaking."""
    if limit < 1:
        raise ValueError("Invalid limit")
    if len(scores) <= limit:
        return np.argsort(-scores, kind="stable")
    threshold = np.partition(scores, -limit)[-limit]
    above = np.flatnonzero(scores > threshold)
    tied = np.flatnonzero(scores == threshold)[:limit-len(above)]
    selected = np.concatenate((above,tied))
    return selected[np.argsort(-scores[selected],kind="stable")]


def rank(unit, query, limit, score=None):
    if not 0 <= query < len(unit) or limit < 1:
        raise ValueError("Invalid query or limit")
    values = unit @ unit[query] if score is None else score(unit, query)
    return [(int(i), float(values[i])) for i in topk(values,limit+1)
            if i != query][:limit]
