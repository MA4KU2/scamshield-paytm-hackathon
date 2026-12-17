"""Small ULID-style id generator (time-sortable, no extra dependency)."""
import os
import time

_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _b32(value: int, length: int) -> str:
    out = []
    for _ in range(length):
        out.append(_ALPHABET[value & 31])
        value >>= 5
    return "".join(reversed(out))


def ulid() -> str:
    ts = int(time.time() * 1000)
    rnd = int.from_bytes(os.urandom(10), "big")
    return _b32(ts, 10) + _b32(rnd, 16)


def txn_id() -> str:
    return "t_" + ulid()


def complaint_id() -> str:
    return "c_" + ulid()
