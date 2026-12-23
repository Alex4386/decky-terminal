import unittest

from tests import helpers  # noqa: F401  (sets sys.path)
from decky_terminal.common import Common


class MergeDictTest(unittest.TestCase):
    def test_nested_merge_keeps_existing_keys(self):
        merged = Common.merge_dict({"a": 1, "n": {"x": 1}}, {"n": {"y": 2}, "b": False})
        self.assertEqual(merged, {"a": 1, "n": {"x": 1, "y": 2}, "b": False})

    def test_scalar_overwrites(self):
        self.assertEqual(Common.merge_dict({"a": 1}, {"a": 2}), {"a": 2})


if __name__ == "__main__":
    unittest.main()
