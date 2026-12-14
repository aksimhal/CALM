"""
Reading and writing tensors in the safetensors format (an 8-byte header
length, a JSON header, then raw little-endian data), with numpy only, so the
package needs no extra dependency. Files are readable by the ``safetensors``
library.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np

_DTYPES = {'F32': np.float32, 'F64': np.float64, 'I64': np.int64}
_NAMES = {np.dtype(v): k for k, v in _DTYPES.items()}


def save(tensors: dict, path) -> None:
    """Write {name: array} to ``path``."""
    header, chunks, offset = {}, [], 0
    for name in sorted(tensors):
        a = np.ascontiguousarray(tensors[name])
        a = a.astype(a.dtype.newbyteorder('<'), copy=False)
        raw = a.tobytes()
        header[name] = {'dtype': _NAMES[a.dtype.newbyteorder('=')],
                        'shape': list(a.shape),
                        'data_offsets': [offset, offset + len(raw)]}
        chunks.append(raw)
        offset += len(raw)
    head = json.dumps(header, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 8)
    with open(Path(path), 'wb') as f:
        f.write(struct.pack('<Q', len(head)))
        f.write(head)
        for raw in chunks:
            f.write(raw)


def load(path) -> dict:
    """Read {name: array} from ``path``."""
    blob = Path(path).read_bytes()
    (n,) = struct.unpack('<Q', blob[:8])
    header = json.loads(blob[8:8 + n])
    data = memoryview(blob)[8 + n:]
    out = {}
    for name, info in header.items():
        if name == '__metadata__':
            continue
        start, end = info['data_offsets']
        dtype = np.dtype(_DTYPES[info['dtype']]).newbyteorder('<')
        out[name] = np.frombuffer(data[start:end], dtype=dtype).reshape(
            info['shape']).astype(dtype.newbyteorder('='))
    return out
