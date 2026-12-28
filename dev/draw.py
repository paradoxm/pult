"""Ask Claude Code on this machine for a module, with the words Pult itself uses.

uv run dev/draw.py <folder> "<request>"    the module lands in <folder>/out/modules
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

PULT = Path(__file__).parents[1] / "custom_components" / "pult"
SYSTEM = eval(re.search(r"^SYSTEM = (\(.*?^\))", (PULT / "agent.py").read_text(), re.S | re.M)[1])
ENTITIES = [
    ("camera.gate", "Gate"),
    ("vacuum.robot", "Robot"),
    ("alarm_control_panel.home", "Home"),
    ("sensor.robot_battery", "Robot battery"),
    ("binary_sensor.window", "Kitchen window"),
]

work, request = Path(sys.argv[1]), sys.argv[2]
(work / "out" / "modules").mkdir(parents=True)
shutil.copytree(PULT / "modules", work / "in" / "modules", ignore=shutil.ignore_patterns("*.json"))
shutil.copy(PULT / "frontend_design" / "SKILL.md", work / "in" / "FRONTEND_DESIGN.md")
shutil.copy(PULT / "modules" / "theme.json", work / "in" / "theme.json")
layout = json.dumps({"pages": [{"id": "home", "title": "Home", "widgets": []}]})
(work / "in" / "layout.json").write_text(layout)
(work / "in" / "entities.json").write_text(
    "[\n" + ",\n".join(json.dumps({"id": i, "name": n}) for i, n in ENTITIES) + "\n]"
)
prompt = (
    f"layout.json:\n{layout}\n\ntheme.json:\n{(work / 'in' / 'theme.json').read_text()}\n\n"
    f"The page on screen: home\nThe user asks:\n{request}"
)
tools = "Read,Write,Edit,Glob,Grep"
command = ["claude", "-p", "--model", "opus", "--system-prompt", SYSTEM + (PULT / "GUIDE.md").read_text()]
command += ["--tools", tools, "--permission-mode", "acceptEdits", "--strict-mcp-config"]
command += ["--setting-sources", "", "--output-format", "json"]
done = subprocess.run(command, input=prompt, cwd=work, capture_output=True, text=True, timeout=540)
answer = json.loads(done.stdout)
usage = answer.get("usage", {})
print(answer.get("result"), "|", answer.get("duration_ms", 0) // 1000, "s | out", usage.get("output_tokens"))
print([p.name for p in (work / "out" / "modules").iterdir()], (work / "in" / "layout.json").read_text()[:600])
