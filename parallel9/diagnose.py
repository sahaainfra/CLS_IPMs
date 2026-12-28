"""Publish only sanitized runner summaries for the pinned ERP-073 audit."""
import json, re, subprocess, time

def api(path):
    return subprocess.check_output(["gh", "api", "repos/sahaainfra/CLS_IPMs/actions/" + path],
                                   stderr=subprocess.DEVNULL).decode(errors="replace")

seen = set()
while True:
    jobs = json.loads(api("runs/52254670344/jobs?per_page=100"))["jobs"]
    assert len(jobs) == 15 and all(j["head_sha"] == "e0f0e13522cb97a7539b758f172f4a28344d3afb" for j in jobs)
    for job in jobs:
        if job["conclusion"] != "failure" or job["id"] in seen:
            continue
        log = api(f"jobs/{job['id']}/logs")
        lines = []
        for line in log.splitlines():
            line = line.partition(" ")[2]
            if re.match(r"^(Failure [0-9a-f-]+ |Product commit |AssertionError|Error: |  (unexpected|expected|skipped|flaky):|} global errors|[+-]   '[0-9a-f-]+@)", line):
                lines.append(re.sub(r"[^a-zA-Z0-9 @.,()+_-]", " ", line[:310]))
        print(f"::notice::{job['name']} {len(lines)} entries " + " / ".join(lines)[:5500], flush=True)
        seen.add(job["id"])
    if all(j["status"] == "completed" for j in jobs):
        break
    time.sleep(45)
