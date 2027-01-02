#!/usr/bin/env python3
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_pr_size


class CheckPrSizeTest(unittest.TestCase):
    def test_tests_and_generated_files_are_not_counted(self):
        numstat = "\0".join([
            "10\t5\tsrc/app/features/tags/tags.component.ts",
            "3\t0\tsrc/main/java/com/example/TestService.java",
            "100\t0\tsrc/app/features/tags/tags.component.spec.ts",
            "200\t1\te2e/tags.spec.ts",
            "50\t0\tsrc/test/java/com/example/TagTest.java",
            "900\t900\tsrc/app/generated/api-types.ts",
            "40\t2\tpackage-lock.json",
            "-\t-\tsrc/assets/logo.png",
            "",
        ])
        self.assertEqual({"counted": 18, "tests": 351, "generated": 1842}, check_pr_size.totals(numstat))

    def test_a_moved_file_counts_only_its_edited_lines(self):
        def git(*args):
            return subprocess.run(
                ["git", "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false",
                 "-c", "core.hooksPath=/dev/null", "-C", repo, *args],
                capture_output=True, text=True, check=True,
            ).stdout.strip()

        def write(path, lines):
            full = os.path.join(repo, path)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w") as file:
                file.write("".join(f"{line}\n" for line in lines))

        with tempfile.TemporaryDirectory() as repo:
            git("init", "-q")
            for name in ("moved", "edited", "copied", "deleted"):
                write(f"src/old/{name}.ts", [f"{name} {number}" for number in range(100)])
            git("add", "-A")
            git("commit", "-qm", "before")
            base = git("rev-parse", "HEAD")
            os.makedirs(os.path.join(repo, "src/new"))
            for name in ("moved", "edited"):
                git("mv", f"src/old/{name}.ts", f"src/new/{name}.ts")
            write("src/new/edited.ts", ["changed"] + [f"edited {number}" for number in range(1, 100)])
            write("src/new/copied.ts", [f"copied {number}" for number in range(100)])
            write("src/new/added.ts", [f"added {number}" for number in range(30)])
            git("rm", "-q", "src/old/deleted.ts")
            git("add", "-A")
            git("commit", "-qm", "after")

            files = {path: (lines, source) for path, lines, source in check_pr_size.changed_files(
                check_pr_size.numstat(base, git("rev-parse", "HEAD"), repo))}

        self.assertEqual({
            "src/new/moved.ts": (0, "src/old/moved.ts"),
            "src/new/edited.ts": (2, "src/old/edited.ts"),
            "src/new/copied.ts": (100, None),
            "src/new/added.ts": (30, None),
            "src/old/deleted.ts": (100, None),
        }, files)

    def test_the_target_warns_and_the_limit_fails(self):
        self.assertEqual(0, check_pr_size.verdict(600)[0])
        self.assertNotIn("::", check_pr_size.verdict(600)[1])
        self.assertEqual(0, check_pr_size.verdict(999)[0])
        self.assertIn("::warning", check_pr_size.verdict(601)[1])
        self.assertEqual(1, check_pr_size.verdict(1000)[0])


if __name__ == "__main__":
    unittest.main()
