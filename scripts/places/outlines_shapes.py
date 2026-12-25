"""Reads the packed neighborhood shapes in public/data back into shapes."""
import numpy as np, shapely
def rings(b):
    out = []
    for r in b: out.append(np.cumsum(np.array(r).reshape(-1, 2), axis=0) / 1e5)
    return out
def area(b):
    """Rings back to shapes. A ring inside another is a hole."""
    g = shapely.Polygon()
    for r in rings(b): g = g.symmetric_difference(shapely.make_valid(shapely.Polygon(r)))
    return g
