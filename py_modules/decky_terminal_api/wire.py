"""Protobuf encoding for decky_terminal.proto, standard library only.

Neither SteamOS nor Decky's Python has a protobuf package. The schema is read from
the .proto itself and covers what it uses: flat messages with string, bytes, bool,
int32, uint32 and message fields. Messages are dicts of the fields that are set.
"""

import os
import re
import struct
from typing import Dict, List, NamedTuple, Tuple

HEADER = struct.Struct(">I")
VARINT, FIXED64, LENGTH, FIXED32 = 0, 1, 2, 5


class WireError(ValueError):
    pass


class Field(NamedTuple):
    number: int
    name: str
    type: str
    repeated: bool


def load_schema(path: str) -> Dict[str, List[Field]]:
    with open(path, encoding="utf-8") as f:
        text = re.sub(r"//.*", "", f.read())
    schema = {}
    for name, body in re.findall(r"^message (\w+) \{(\}|.*?^\})$", text, re.M | re.S):
        fields = re.findall(r"^\s*(repeated |optional )?(\w+) (\w+) = (\d+);", body, re.M)
        schema[name] = [Field(int(number), field, kind, label == "repeated ") for label, kind, field, number in fields]
    return schema


SCHEMA = load_schema(os.path.join(os.path.dirname(os.path.abspath(__file__)), "decky_terminal.proto"))


def _varint(value: int) -> bytes:
    value &= (1 << 64) - 1
    out = bytearray()
    while value > 0x7F:
        out.append(value & 0x7F | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def _read_varint(data: bytes, pos: int) -> Tuple[int, int]:
    value = 0
    for shift in range(0, 70, 7):
        if pos >= len(data):
            raise WireError("truncated message")
        byte = data[pos]
        pos += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value & ((1 << 64) - 1), pos
    raise WireError("invalid varint")


def encode(message: str, values: dict) -> bytes:
    out = bytearray()
    known = {f.name: f for f in SCHEMA[message]}
    for name, value in values.items():
        if value is None:
            continue
        field = known[name]
        for item in value if field.repeated else [value]:
            if field.type in ("bool", "int32", "uint32"):
                out += _varint(field.number << 3 | VARINT) + _varint(int(item))
                continue
            if field.type == "string":
                payload = item.encode("utf-8", errors="replace")
            elif field.type == "bytes":
                payload = bytes(item)
            else:
                payload = encode(field.type, item)
            out += _varint(field.number << 3 | LENGTH) + _varint(len(payload)) + payload
    return bytes(out)


def decode(message: str, data: bytes) -> dict:
    values: dict = {}
    known = {f.number: f for f in SCHEMA[message]}
    pos = 0
    while pos < len(data):
        key, pos = _read_varint(data, pos)
        number, wire_type = key >> 3, key & 7
        if wire_type == VARINT:
            raw, pos = _read_varint(data, pos)
        else:
            if wire_type == LENGTH:
                size, pos = _read_varint(data, pos)
            elif wire_type in (FIXED64, FIXED32):
                size = 8 if wire_type == FIXED64 else 4
            else:
                raise WireError("invalid wire type")
            if size > len(data) - pos:
                raise WireError("truncated message")
            raw, pos = data[pos:pos + size], pos + size

        field = known.get(number)
        if field is None:
            continue  # from a newer peer
        if wire_type != (VARINT if field.type in ("bool", "int32", "uint32") else LENGTH):
            raise WireError("wrong type for %s.%s" % (message, field.name))
        if field.type == "bool":
            value = raw != 0
        elif field.type == "uint32":
            value = raw & 0xFFFFFFFF
        elif field.type == "int32":
            value = (raw & 0xFFFFFFFF ^ 0x80000000) - 0x80000000
        elif field.type == "string":
            try:
                value = raw.decode("utf-8")
            except UnicodeDecodeError:
                raise WireError("%s.%s is not UTF-8" % (message, field.name))
        elif field.type == "bytes":
            value = raw
        else:
            value = decode(field.type, raw)
        if field.repeated:
            values.setdefault(field.name, []).append(value)
        else:
            values[field.name] = value
    return values


def frame(message: str, **values) -> bytes:
    payload = encode(message, values)
    return HEADER.pack(len(payload)) + payload
