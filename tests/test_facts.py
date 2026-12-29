"""python tests/test_facts.py - what the server reads out of commands and test output."""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import volto


def tool(cmd, name="Bash"):
    return volto.tool_facts({"name": name, "id": "1", "input": {"command": cmd}})


class Facts(unittest.TestCase):
    def test_kinds(self):
        for cmd in ("pytest -q", "cd app && npm test", "npm run test", "npx vitest run", "python -m pytest a.py", "python3 -m unittest", "go test ./...", "cargo test",
                    "mvn -q clean verify", "./gradlew test", "ng test --watch=false", "CI=1 yarn test", "dotnet test", "./mvnw.cmd test", ".venv/bin/python -m pytest",
                    "npm t", "npm run test:unit", "python tests/test_facts.py", "ls\nnpm test"):
            self.assertEqual(tool(cmd)["kind"], "test", cmd)
        for cmd in ("npm run build", "tsc --noEmit", "mvn compile", "make", "cargo build", "npx eslint .", "mvn package -DskipTests"):
            self.assertEqual(tool(cmd)["kind"], "build", cmd)
        for cmd in ("grep pytest README.md", "echo npm test", "ls tests", "git commit -m 'npm test'", "cat test.py", "pip install pytest", "cat <<'E'\npytest\nE", "git log",
                    "test -f a && echo b", "t=1", "B=https://x.y/m\nt=1 curl $B", "ls\n test -d x", "python scripts/build.py"):
            self.assertEqual(tool(cmd)["kind"], "", cmd)

    def test_changes(self):
        for cmd in ("sed -i s/a/b/ x.js", "cat > a.py <<E\nx\nE", "git checkout main", "git stash pop", "npx eslint . --fix", "mv a.js b.js", "sed -i s/a/b/ x.js && npm run build", "python - <<E\nopen('a.js','w').write('')\nE"):
            self.assertIn("file", tool(cmd), cmd)
        for cmd in ("ls 2>/dev/null", "cat a.py", "npm ci > out.log", "grep x 2>&1", "echo x > /tmp/a.py", "rm -rf /tmp/x.js", "git status", "git log --oneline"):
            self.assertNotIn("file", tool(cmd), cmd)
        self.assertNotIn("file", volto.tool_facts({"name": "Write", "id": "1", "input": {"file_path": "README.md"}}))
        self.assertEqual(volto.tool_facts({"name": "Edit", "id": "1", "input": {"file_path": "a.py"}})["file"], "a.py")

    def test_place(self):
        run = lambda cwd, cmd: volto.tool_facts({"name": "Bash", "id": "1", "input": {"command": cmd}}, cwd)
        a, b = run("C:\\p\\web", "npm test 2>&1 | tail"), run("C:\\p", "cd /c/p/web && npm test")
        self.assertEqual((a["cmd"], a["dir"]), (b["cmd"], b["dir"]))
        self.assertNotEqual(a["dir"], run("C:\\p", "cd api && npm test")["dir"])
        self.assertTrue(run("", "npm test && sed -i s/a/b/ x.js")["late"])
        self.assertFalse(run("", "sed -i s/a/b/ x.js && npm test")["late"])
        agent = lambda kind: volto.tool_facts({"name": "Agent", "id": "1", "input": {"subagent_type": kind}})
        self.assertTrue(agent("general-purpose")["agent"])
        self.assertNotIn("agent", agent("Explore"))

    def test_counts(self):
        for text, want in (("== 2 failed, 40 passed in 3.1s ==", (2, 40)), ("== 40 passed, 1 warning in 3.1s ==", (0, 40)), ("Test Suites: 1 failed, 3 passed, 4 total\nTests:       2 failed, 40 passed, 42 total", (2, 40)),
                           (" Test Files  1 failed | 2 passed (3)\n      Tests  2 failed | 40 passed (42)", (2, 40)),
                           ("Tests run: 4, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.1 s\n[INFO] Tests run: 42, Failures: 1, Errors: 1, Skipped: 0", (2, 40)),
                           ("Ran 42 tests in 0.1s\n\nOK", (0, 42)), ("Ran 42 tests in 0.1s\n\nFAILED (failures=1, errors=1)", (2, 40)), ("ok  \tapp/a\t0.1s\nok  \tapp/b\t0.1s", (0, 2)),
                           ("--- FAIL: TestA (0.00s)\nFAIL\tapp/a\t0.1s", (1, 0)), ("test result: ok. 40 passed; 0 failed; 0 ignored", (0, 40)), ("Failed!  - Failed:     2, Passed:    40, Skipped: 0", (2, 40)),
                           ("  40 passing (2s)\n  2 failing", (2, 40)), ("Executed 1 of 42 SUCCESS\nExecuted 42 of 42 (2 FAILED)", (2, 40)), ("# tests 42\n# pass 40\n# fail 2", (2, 40)), ("no tests ran in 0.01s", (0, 0)), ("hello", (0, 0))):
            self.assertEqual(volto.counts(text), want, text)

    def test_launcher(self):
        import runpy, sys, tempfile, contextlib, io
        from pathlib import Path
        import shortcut
        with tempfile.TemporaryDirectory() as d:
            for v in ("0.9.0", "0.10.0", "junk"):
                p = Path(d, "cache", v, "scripts")
                p.mkdir(parents=True)
                (p / "volto.py").write_text(f"print({v!r})")
            launcher, out, argv, path = Path(d, "launch.pyw"), io.StringIO(), sys.argv[:], sys.path[:]
            launcher.write_text(shortcut.LAUNCHER.format(root=str(Path(d, "cache", "0.9.0"))), encoding="utf-8")
            with contextlib.redirect_stdout(out):
                runpy.run_path(str(launcher))
            sys.argv[:], sys.path[:] = argv, path
            self.assertEqual(out.getvalue().strip(), "0.10.0")

    def test_scratch(self):
        def file(path, cwd):
            return volto.tool_facts({"name": "Edit", "id": 1, "input": {"file_path": path}}, cwd).get("file")
        self.assertTrue(file("C:\\x\\Temp\\proj\\a.py", "C:\\x\\Temp\\proj"))
        self.assertTrue(file("/tmp/proj/a.py", "/tmp/proj"))
        self.assertTrue(file("C:\\p\\a.py", "C:\\p"))
        self.assertIsNone(file("C:\\x\\Temp\\other.py", "C:\\p"))
        self.assertIsNone(file("C:\\x\\Temp\\proj\\scratchpad\\a.py", "C:\\x\\Temp\\proj"))

    def test_same_run(self):
        def run(cmd, cwd="C:\\p"):
            e = volto.tool_facts({"name": "Bash", "id": 1, "input": {"command": cmd}}, cwd)
            return e["cmd"], e["dir"]
        plain = run("python -m unittest")
        for same in ("python -m unittest; ls -la; cat *.py", "sed -i 's/a - b/a + b/' calc.py && cat calc.py && python -m unittest", "python -m unittest 2>&1 | tail -5", "cd /c/p && python -m unittest"):
            self.assertEqual(run(same), plain, same)
        self.assertEqual(run("ls; cd api && npm test"), run("npm test", "C:\\p\\api"))
        for other in ("ls; cd api && python -m unittest", "python -m unittest test_a", "(cd api; ls); python -m unittest", "export CI=1; python -m unittest", "python -m unittest; cd api; python -m unittest"):
            self.assertNotEqual(run(other), plain, other)
        self.assertNotEqual(run('pytest -k "a;b"'), run('pytest -k "a;c"'))

    def test_voice(self):
        import json, datetime
        now = datetime.datetime.now(datetime.timezone.utc)
        def talk(text, ago=0):
            said = (now - datetime.timedelta(seconds=ago)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            return list(volto.parse(json.dumps({"type": "system", "subtype": "voice_call_talk", "isMeta": True, "origin": {"kind": "voice-call", "saidAt": said},
                                                "content": "[TALK FROM A VOICE CALL - NOT USER INPUT]\n" + text})))
        self.assertEqual(talk("User (voice): hello there"), [{"t": "talk", "who": "user", "text": "hello there", "late": False}])
        self.assertEqual([(e["who"], e["text"]) for e in talk("Claude (voice): one\ntwo\nUser (voice): three")], [("claude", "one\ntwo"), ("user", "three")])
        self.assertTrue(talk("Claude (voice): old news", 60)[0]["late"])
        def local(text):
            return list(volto.parse(json.dumps({"type": "system", "subtype": "local_command", "content": f"<local-command-stdout>{text}</local-command-stdout>"})))
        self.assertEqual(local("Started a call with Claude."), [{"t": "call", "on": True}])
        self.assertEqual(local("Ended the call. Turned off voice mode"), [{"t": "call", "on": False}])
        self.assertEqual(local("Compacted"), [])

    def test_results(self):
        def result(content, bad=False):
            return volto.result_facts({"tool_use_id": "1", "content": content, "is_error": bad})
        self.assertTrue(result("The user doesn't want to proceed with this tool use.", True)["denied"])
        self.assertFalse(result("ssh: Permission denied (publickey)", True)["denied"])
        self.assertTrue(result("Command running in background with ID: x")["background"])
        self.assertEqual(result([{"type": "text", "text": "\x1b[31m1 failed\x1b[0m, 2 passed in 1s"}])["fail"], 1)
        self.assertTrue(result("3 passed\nCommand did not complete within its 60s timeout and was moved to the background (ID: x)")["background"])
        for text in ("[INFO] BUILD FAILURE", "Test Suites: 1 failed, 3 passed, 4 total\nTests: 9 passed, 9 total", "a.ts(1,2): error TS2322: no"):
            self.assertTrue(result(text)["broken"], text)
        self.assertFalse(result("9 passed in 1s")["broken"])
        self.assertEqual(result(None)["pass"], 0)


if __name__ == "__main__":
    unittest.main()
