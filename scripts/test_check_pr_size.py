#!/usr/bin/env python3
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_pr_size


class CheckPrSizeTest(unittest.TestCase):
    def test_tests_and_generated_files_are_not_counted(self):
        numstat = "\n".join([
            "10\t5\tsrc/app/features/tags/tags.component.ts",
            "3\t0\tsrc/main/java/com/example/TestService.java",
            "100\t0\tsrc/app/features/tags/tags.component.spec.ts",
            "200\t1\te2e/tags.spec.ts",
            "50\t0\tsrc/test/java/com/example/TagTest.java",
            "900\t900\tsrc/app/generated/api-types.ts",
            "40\t2\tpackage-lock.json",
            "-\t-\tsrc/assets/logo.png",
        ])
        self.assertEqual({"counted": 18, "tests": 351, "generated": 1842}, check_pr_size.totals(numstat))

    def test_the_target_warns_and_the_limit_fails(self):
        self.assertEqual(0, check_pr_size.verdict(600)[0])
        self.assertNotIn("::", check_pr_size.verdict(600)[1])
        self.assertEqual(0, check_pr_size.verdict(999)[0])
        self.assertIn("::warning", check_pr_size.verdict(601)[1])
        self.assertEqual(1, check_pr_size.verdict(1000)[0])


if __name__ == "__main__":
    unittest.main()
