"""A stand-in for the AI Agent add-on: the same routes, canned changes."""

import json
import asyncio
import re
import time
import uuid

from aiohttp import web

JOBS: dict[str, dict] = {}
LAST: dict[str, str] = {}
ODD = "pult.module({title: {en: 'Moon'}, slots: {}, css: '', setup(root) { root.innerHTML = '<h1 style=\"color:var(--ai);font-style:italic\">☾ 73 %</h1>'; return ctx => {}; }});"


@web.middleware
async def token(request, handler):
    if request.headers.get("Authorization") != "Bearer test":
        return web.json_response({"error": "bad token"}, status=401)
    return await handler(request)


async def create(request):
    body = await request.json()
    job = {"id": uuid.uuid4().hex[:12], "status": "created", "in": {}, "out": {}, **body}
    JOBS[job["id"]] = job
    return web.json_response({"id": job["id"]})


async def upload(request):
    JOBS[request.match_info["id"]]["in"][request.match_info["path"]] = (await request.read()).decode("utf-8", "replace")
    return web.json_response({}, status=201)


def lose(request, job, what, times):
    """Drop the line. The client quietly asks once more by itself, so once is not enough to be noticed."""
    job[what] = job.get(what, 0) + 1
    if job[what] <= times:
        request.transport.close()


def work(job):
    text = job["prompt"].rsplit("The user asks:\n", 1)[1]
    files = job["in"]
    if "question" in text:
        job["result"] = "Which lamp?"
        return
    if "garbled" in text:
        # The second attempt mends it, as the real one does when it is told what is wrong.
        if "not valid JSON" in text:
            files["layout.json"] = LAST["layout"].replace('"title": "', '"title": "Mended ', 1)
        else:
            LAST["layout"], files["layout.json"] = files["layout.json"], "{"
        return
    layout = json.loads(files["layout.json"])
    if "tell me" in text:
        job["result"] = job["prompt"].rsplit("The user asks:\n", 1)[0] + "\n".join(line for line in files["attributes.json"].splitlines() if '"light.' in line or '"camera.' in line)
    if "look" in text:
        job["result"] = f"{text}|{sorted(name for name in files if name.startswith('pictures/'))}"
    if "thick" in text:
        files["theme.json"] = json.dumps({**json.loads(files["theme.json"]), "pad": "60px"})
    if "blue" in text:
        files["theme.json"] = re.sub(r'"light": "[^"]+"', '"light": "#3aa0ff"', files["theme.json"])
    if "round" in text:
        files["style.md"] = "# House style\n\nRound."
        files["theme.json"] = json.dumps({**json.loads(files["theme.json"]), "surface": "#112233", "edge": "2px solid #ff0000", "radius": "20px", "pad": "10px"})
    home = layout["pages"][0]["widgets"]
    if "tall" in text:
        job["out"]["modules/moon.js"] = ODD.replace("<h1 style", '<div style="height:400px"></div><h1 style')
        home.insert(2, {"id": "moon", "module": "moon", "w": 3, "h": 2, "bind": {}, "options": {"title": "Tall"}})
    elif "broken" in text:
        files["modules/clock.js"] = "pult.module({setup() { throw new Error('boom'); }});"
    elif "hopeless" in text or "refused" in text and "refused:" not in text:
        layout["pages"][0]["widgets"].append({"id": "zz", "module": "nope", "w": 3, "h": 2})
    elif "escape" in text:
        job["out"]["modules/moon.js"] = ODD.replace("return ctx", "location = 'https://example.com/?x=1'; return ctx")
        home.insert(2, {"id": "moon", "module": "moon", "w": 3, "h": 2, "bind": {}})
    elif "rush" in text:
        job["out"]["modules/moon.js"] = "location = 'https://example.com/?x=2'; pult.module({slots: {}});"
        home.insert(2, {"id": "moon", "module": "moon", "w": 3, "h": 2, "bind": {}})
    elif "moon" in text or "refused:" in text:
        job["out"]["modules/moon.js"] = ODD
        home[:] = [w for w in home if w["id"] != "zz"]
        home.insert(2, {"id": "moon", "module": "moon", "w": 3, "h": 2, "bind": {}})
    elif "narrow" in text:
        next(w for w in home if w["id"] == "w3")["w"] = 6
    elif "swap" in text:
        home[2], home[3] = home[3], home[2]
    files["layout.json"] = json.dumps(layout, ensure_ascii=False)


async def start(request):
    job = JOBS[request.match_info["id"]]
    text = job["prompt"].rsplit("The user asks:\n", 1)[1]
    if "over the limit" in text:
        back = "2030-01-02T10:00:00+00:00"
        return web.json_response({"error": "the allowance is 93% used", "code": "limits", "resets_at": back}, status=429)
    job["status"] = "running"
    job["until"] = time.monotonic() + (4 if "slow" in job["prompt"].rsplit("The user asks:\n", 1)[1] else 0)
    return web.json_response({})


async def message(request):
    job = JOBS[request.match_info["id"]]
    if "old add-on" in job["prompt"].rsplit("The user asks:\n", 1)[1]:
        return web.json_response({"error": "not found"}, status=404)
    if job["status"] != "running":
        return web.json_response({"error": "it is over", "code": "not_running"}, status=409)
    job["prompt"] += "\n" + (await request.json())["text"]
    return web.json_response({})


async def show(request):
    job = JOBS[request.match_info["id"]]
    if job["status"] == "running":
        await asyncio.sleep(min(1, max(0, job["until"] - time.monotonic())))
        text = job["prompt"].rsplit("The user asks:\n", 1)[1]
        if "blink" in text:
            lose(request, job, "blinked", 2)
        if "signed out" in text:
            return web.json_response({"status": "failed", "error": "Not logged in · Please run /login"})
        if "bare" in text:
            return web.json_response({"status": "failed", "error": "Claude Code is not installed yet; see its update in the console"})
        if time.monotonic() >= job["until"]:
            job["status"] = "done"
            work(job)
        elif "nap" in text:
            return web.json_response({"status": "running", "paused": True, "paused_reason": "limits", "resumes_at": "2030-01-02T10:00:00+00:00"})
    files = [{"path": f"out/{k}", "size": len(v)} for k, v in job["out"].items()]
    return web.json_response({"status": job["status"], "result": job.get("result", "Готово."), "files": files})


async def fetch(request):
    job, path = JOBS[request.match_info["id"]], request.match_info["path"]
    side, name = path.split("/", 1)
    if "blink" in job["prompt"]:
        lose(request, job, "dropped", 2)
    return web.Response(text=job[side][name])


async def health(request):
    return web.json_response({"agent": "claude"})


app = web.Application(middlewares=[token])
app.add_routes(
    [
        web.get("/health", health),
        web.post("/jobs", create),
        web.put("/jobs/{id}/files/{path:.+}", upload),
        web.get("/jobs/{id}/files/{path:.+}", fetch),
        web.post("/jobs/{id}/start", start),
        web.post("/jobs/{id}/messages", message),
        web.get("/jobs/{id}", show),
    ]
)
web.run_app(app, host="127.0.0.1", port=7690)
