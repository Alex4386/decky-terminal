import unittest

from tests import helpers  # noqa: F401  (sets sys.path)
from decky_terminal_api import wire

try:
    from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
except ImportError:
    descriptor_pb2 = None

SAMPLES = [
    ("Request", dict(list={})),
    ("Request", dict(spawn=dict(command=["sh", "-c", "echo \u00e9"], cwd="/", size=dict(rows=24, cols=300)))),
    ("Request", dict(input=bytes(range(256)) * 3)),
    ("Response", dict(exited=dict(exit_code=-9))),
    ("Response", dict(exited={})),
    ("Response", dict(terminals=dict(terminals=[dict(id="a", external=True, pid=4000000000), dict(id="b", exit_code=0)]))),
]


class WireTest(unittest.TestCase):
    def test_round_trip(self):
        for message, values in SAMPLES:
            self.assertEqual(wire.decode(message, wire.encode(message, values)), values)

    def test_known_bytes(self):
        self.assertEqual(wire.frame("Request", kill=dict(id="ab")), b"\0\0\0\x06\x22\x04\x0a\x02ab")
        self.assertEqual(wire.encode("Exited", dict(exit_code=None)), b"")

    def test_unknown_fields_are_skipped(self):
        extra = b"\xa0\x06\x01" + b"\xa2\x06\x01x" + b"\xa5\x06abcd" + b"\xa1\x06abcdefgh"
        self.assertEqual(wire.decode("Kill", extra + wire.encode("Kill", dict(id="ab"))), dict(id="ab"))

    def test_malformed(self):
        for data in (b"\x0a", b"\x0a\x05ab", b"\x80" * 11, b"\x08\x01", b"\x0b", b"\x0a\x01\xff", b"\xa5\x06a"):
            with self.assertRaises(wire.WireError, msg=data):
                wire.decode("Kill", data)

    def test_schema_is_complete(self):
        scalars = {"string", "bytes", "bool", "int32", "uint32"}
        for fields in wire.SCHEMA.values():
            self.assertEqual(len({f.number for f in fields}), len(fields))
            for field in fields:
                self.assertTrue(field.type in scalars or field.type in wire.SCHEMA, field)

    @unittest.skipIf(descriptor_pb2 is None, "protobuf is not installed")
    def test_matches_google_protobuf(self):
        proto = descriptor_pb2.FieldDescriptorProto
        file = descriptor_pb2.FileDescriptorProto(name="t.proto", package="t", syntax="proto3")
        for name, fields in wire.SCHEMA.items():
            message = file.message_type.add(name=name)
            for f in fields:
                field = message.field.add(name=f.name, number=f.number, label=3 if f.repeated else 1)
                if f.type in wire.SCHEMA:
                    field.type, field.type_name = proto.TYPE_MESSAGE, ".t." + f.type
                else:
                    field.type = getattr(proto, "TYPE_" + f.type.upper())
        pool = descriptor_pool.DescriptorPool()
        pool.Add(file)
        for name, values in SAMPLES:
            descriptor = pool.FindMessageTypeByName("t." + name)
            if hasattr(message_factory, "GetMessageClass"):
                cls = message_factory.GetMessageClass(descriptor)
            else:  # before protobuf 4.22
                cls = message_factory.MessageFactory(pool).GetPrototype(descriptor)
            parsed = cls.FromString(wire.encode(name, values))
            self.assertEqual(wire.decode(name, parsed.SerializeToString()), wire.decode(name, cls(**values).SerializeToString()))
            self.assertEqual(parsed, cls(**values))


if __name__ == "__main__":
    unittest.main()
