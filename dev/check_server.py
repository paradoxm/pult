"""What the server promises to several screens: uv run --with aiohttp python dev/check_server.py, on a fresh dev/run.sh."""

import asyncio
import base64
import copy
import json
import subprocess
import sys

import aiohttp

URL = "http://127.0.0.1:8124"
failed = []


def ok(name, passed, more=""):
    print("ok  " if passed else "FAIL", name, "" if passed else more)
    if not passed:
        failed.append(name)


def files(command):
    """What happens to the files of the dashboard behind its back."""
    return subprocess.run(["docker", "exec", "-w", "/config/pult", "pult-test", "sh", "-c", command], check=True, capture_output=True, text=True).stdout


class Screen:
    def __init__(self, socket):
        self.socket, self.last, self.events = socket, 0, []

    @classmethod
    async def open(cls, session, token):
        socket = await session.ws_connect(URL + "/api/websocket", max_msg_size=0)
        await socket.receive_json()
        await socket.send_json({"type": "auth", "access_token": token})
        await socket.receive_json()
        screen = cls(socket)
        await screen("pult/subscribe")
        return screen

    async def __call__(self, kind, **more):
        self.last += 1
        await self.socket.send_json({"id": self.last, "type": kind, **more})
        while (answer := await self.socket.receive_json())["type"] == "event" or answer["id"] != self.last:
            if answer["type"] == "event":
                self.events.append(answer["event"]["type"])
        return answer["result"] if answer["success"] else answer["error"]


async def main():
    admin = json.load(open("/tmp/ha_tokens.json"))["access_token"]
    head = {"Authorization": f"Bearer {admin}"}
    async with aiohttp.ClientSession() as session:
        screen = await Screen.open(session, admin)

        async def settings(answer):
            [entry] = await screen("config_entries/get", domain="pult")
            flows = URL + "/api/config/config_entries/options/flow"
            async with session.post(flows, headers=head, json={"handler": entry["entry_id"]}) as r:
                flow = (await r.json())["flow_id"]
            async with session.post(f"{flows}/{flow}", headers=head, json=answer) as r:
                await r.json()
            await asyncio.sleep(1.5)

        async def settled():
            for _ in range(160):
                if not (data := await screen("pult/get"))["busy"]:
                    return data
                await asyncio.sleep(0.25)
            return data

        user = (await screen("config/auth/create", name="Guest", group_ids=["system-users"]))["user"]
        await screen("config/auth_provider/homeassistant/create", user_id=user["id"], username="guest", password="test-only")
        client = {"client_id": URL + "/"}
        body = {**client, "handler": ["homeassistant", None], "redirect_uri": URL + "/"}
        async with session.post(URL + "/auth/login_flow", json=body) as r:
            flow = (await r.json())["flow_id"]
        body = {**client, "username": "guest", "password": "test-only"}
        async with session.post(f"{URL}/auth/login_flow/{flow}", json=body) as r:
            code = (await r.json())["result"]
        form = {**client, "grant_type": "authorization_code", "code": code}
        async with session.post(URL + "/auth/token", data=form) as r:
            guest = await Screen.open(session, (await r.json())["access_token"])

        start = await screen("pult/get")
        rooms = start["current"]["layout"]["pages"][2]["widgets"]
        ok("a room with a thermometer and no heating starts with a graph", any(w["module"] == "graph" and w["bind"]["value"] == "sensor.outside_temperature" for w in rooms), rooms)
        first, second = (copy.deepcopy(start["current"]["layout"]) for _ in range(2))
        first["pages"][0]["title"] = "First"
        second["pages"][0]["title"] = "Second"
        saved = await screen("pult/save", layout=first, base=start["revision"])
        late = await screen("pult/save", layout=second, base=start["revision"])
        data = await screen("pult/get")
        ok("an edit of an older dashboard is refused", late.get("code") == "stale" and data["current"]["layout"] == first, late)
        late = await screen("pult/save", layout=second)
        ok("and so is one that does not say", late.get("code") == "stale", late)
        again = await screen("pult/save", layout=second, base=data["revision"], more=True)
        ok("the next touch of an edit is not a version", (await screen("pult/get"))["versions"] == data["versions"] == 1, again)
        await screen("pult/decide", what="undo")
        ok("undo takes back the whole edit", (await screen("pult/get"))["current"]["layout"] == start["current"]["layout"])
        ok("and then there is nothing to undo", (await screen("pult/decide", what="undo")).get("code") == "nothing")
        saved = await screen("pult/save", layout=first, base=start["revision"])
        data = await screen("pult/get")
        ok("a save tells the new revision", saved == {key: data[key] for key in ("revision", "seen")}, saved)

        await screen("pult/ask", text="add a moon")
        mine, theirs = await settled(), await guest("pult/get")
        for what in ("undo", "keep", "revert"):
            late = await screen("pult/decide", what=what, seen=data["seen"])
            now = await screen("pult/get")
            ok(f"{what} on a screen that has not seen the proposal does nothing", late.get("code") == "stale" and now["proposal"] == mine["proposal"] and now["versions"] == mine["versions"], late)
        ok("a proposal is for administrators", mine["proposal"] and theirs["proposal"] is None and not theirs["said"] and not theirs["talk"])
        ok("and everybody hears that something changed", "changed" in guest.events and "progress" not in guest.events, guest.events)
        refused = await guest("pult/decide", what="keep")
        ok("nobody else decides", refused.get("code") == "unauthorized", refused)
        await screen("pult/decide", what="revert")

        await screen("pult/ask", text="which lamp?")
        await settled()
        await screen("pult/ask", text="round")
        rounded = await settled()
        ok("a look is a part of the proposal", rounded["proposal"]["style"].endswith("Round.") and rounded["proposal"]["theme"]["radius"] == "20px")
        await screen("pult/decide", what="revert")
        await screen("pult/ask", text="tell me", screen={"width": 1280, "height": 700, "window": None})
        told = (await settled())["talk"][-1]["text"]
        ok("the AI knows what was said", "User: which lamp?\nYou: Готово." in told and "refused the change" in told and "User: tell me" not in told, told[:600])
        ok("what is on the screen", "1280×700 px" in told and "style.md:" in told)
        ok("and what an entity can do", "supported_color_modes" in told and "access_token" not in told and "entity_picture" not in told)
        if (await screen("pult/get"))["proposal"]:
            await screen("pult/decide", what="revert")
        lamp = next(line.split('"')[3] for line in told.splitlines() if line.startswith('{"id": "light.'))
        await screen("config/entity_registry/update", entity_id=lamp, hidden_by="user")
        await screen("pult/ask", text="tell me")
        # What was said before is told too, so only the list at the end counts.
        told = (await settled())["talk"][-1]["text"].rsplit("style.md:", 1)[1]
        ok("what the person hid stays hidden from the AI", f'"{lamp}"' not in told and '"light.' in told, told[:400])
        await screen("config/entity_registry/update", entity_id=lamp, hidden_by=None)
        if (await screen("pult/get"))["proposal"]:
            await screen("pult/decide", what="revert")

        await screen("pult/ask", text="a question")
        data = await settled()
        ok("an answer with no change is only an answer", data["talk"][-1] == {"who": "ai", "text": "Which lamp?"} and data["proposal"] is None, data["talk"][-1])
        await screen("pult/ask", text="garbled")
        data = await settled()
        ok("a file that is not JSON goes back to the AI once", data["proposal"] and data["proposal"]["layout"]["pages"][0]["title"].startswith("Mended"), data["talk"][-1])
        before = data["current"]
        files("echo '{\"pages\": []}' > proposal/layout.json")
        ok("a proposal spoilt on the disk is not kept", (await screen("pult/decide", what="keep")).get("code") == "invalid" and (await screen("pult/get"))["current"] == before)
        files("echo '{' > proposal/layout.json")
        ok("nor one that cannot be read", (await screen("pult/decide", what="keep")).get("code") == "unsaved")
        data = await screen("pult/get")
        ok("and the dashboard opens without it", data["current"] == before and data["proposal"] is None)
        await screen("pult/decide", what="revert")

        # A file in the way of the folder stands for a disk that takes nothing more.
        versions = data["versions"]
        files("touch history/new")
        ok("a full disk is told", (await screen("pult/save", layout=second, base=data["revision"])).get("code") == "unsaved")
        files("rm history/new")
        data = await screen("pult/get")
        ok("and changes nothing", data["current"] == before and data["versions"] == versions)
        answer = await screen("pult/save", layout={"pages": []}, base=data["revision"])
        ok("a dashboard with no pages is refused", answer.get("code") == "invalid" and (await screen("pult/get"))["current"] == before, answer)
        files("mv talk.json kept.json; mkdir talk.json")
        await screen("pult/ask", text="a question")
        data = await settled()
        ok("a conversation that cannot be saved still goes on", data["talk"][-1]["text"] == "Which lamp?" and not data["busy"], data["talk"][-1])
        files("rmdir talk.json; mv kept.json talk.json")
        files("cp current/layout.json good.json; echo '{' > current/layout.json")
        ok("damaged files are named", (await screen("pult/get")).get("code") == "unreadable")
        await screen("pult/ask", text="a question")
        await asyncio.sleep(1.5)
        files("mv good.json current/layout.json")
        data = await screen("pult/get")
        ok("a request over them ends with an error, not in silence", data["talk"][-1].get("code") == "internal" and not data["busy"], data["talk"][-1])
        ok("and the next one works", (await screen("pult/ask", text="a question")) is None and (await settled())["talk"][-1]["who"] == "ai")

        jpeg = base64.b64encode(b"\xff\xd8\xff picture").decode()
        for bad in ("bm8=", "?", jpeg * 200_000):
            answer = await screen("pult/ask", text="look", pictures=[bad])
            ok("what is not a small JPEG is refused", answer.get("code") == "invalid_format", str(answer)[:200])
        answer = await screen("pult/ask", text=" ")
        ok("an empty request is refused", answer.get("code") == "empty", answer)
        await screen("pult/ask", text="", pictures=[jpeg])
        data = await settled()
        name = data["talk"][-2]["pictures"][0]
        await screen("pult/ask", text="tell me and look")
        told = (await settled())["talk"][-1]["text"]
        ok("a later request still has the picture", told.count(name) == 1, told[:300])
        if (await screen("pult/get"))["proposal"]:
            await screen("pult/decide", what="revert")

        async def follow(first):
            await screen("pult/ask", text=first)
            await asyncio.sleep(1)
            await screen("pult/ask", text="make light blue", pictures=[jpeg])
            now = await screen("pult/get")
            data = await settled()
            await screen("pult/decide", what="revert")
            return now, data

        now, data = await follow("slow moon")
        ok("a message joins the work under way", now["busy"] and not now["queued"] and [line["who"] for line in data["talk"][-3:]] == ["user", "user", "ai"], data["talk"][-3:])
        ok("and both are done at once", "moon" in data["proposal"]["modules"] and data["proposal"]["theme"]["light"] == "#3aa0ff" and data["proposal"]["note"]["asked"] == ["slow moon", "make light blue"], data["proposal"]["note"])
        now, data = await follow("slow moon, old add-on")
        ok("with an older add-on it waits", now["busy"] and len(now["queued"]) == 1 and now["talk"][-1]["text"].startswith("slow"), now["queued"])
        ok("and is done next, over the first", not data["queued"] and [line["who"] for line in data["talk"][-4:]] == ["user", "ai", "user", "ai"] and "moon" in data["proposal"]["modules"] and data["proposal"]["theme"]["light"] == "#3aa0ff", data["talk"][-4:])
        await screen("pult/ask", text="slow, old add-on")
        await asyncio.sleep(1)
        await screen("pult/ask", text="and this")
        await screen("pult/stop")
        data = await settled()
        ok("a stop drops what waits and keeps its words", not data["busy"] and not data["queued"] and [line["text"] for line in data["talk"][-2:]] == ["and this", "stop"], data["talk"][-3:])

        for wish, code in (("over the limit", "limits"), ("signed out", "not_signed_in"), ("bare", "not_installed"), ("hopeless", "refused")):
            await screen("pult/ask", text=wish)
            line = (await settled())["talk"][-1]
            ok(f"what went wrong has a code: {code}", line["who"] == "error" and line.get("code") == code, line)
            if code == "limits":
                ok("and the time to come back", line["at"].startswith("2030"), line)
        await screen("pult/ask", text="blink, moon")
        data = await settled()
        ok("a lost answer does not end the work", data["proposal"] and "moon" in data["proposal"]["modules"], data["talk"][-1:])
        ok("a save over a proposal asks to decide", (await screen("pult/save", layout=first)).get("code") == "decide")
        await screen("pult/decide", what="revert")
        await screen("pult/ask", text="slow nap")
        await asyncio.sleep(2)
        data = await screen("pult/get")
        ok("nothing is decided during the work", (await screen("pult/decide", what="undo")).get("code") == "busy")
        ok("waiting for the limit is told", (data["paused"] or {}).get("at", "").startswith("2030"), data["paused"])
        ok("a save during the work says so", (await screen("pult/save", layout=first)).get("code") == "busy")
        ok("and the wait ends", not (await settled())["busy"])

        screen.last += 2
        for number, kind in ((screen.last - 1, {"type": "pult/ask", "text": "add a moon"}), (screen.last, {"type": "pult/stop"})):
            await screen.socket.send_json({"id": number, **kind})
        data = await settled()
        ok("a request stopped at once leaves nothing behind", not data["busy"], data["talk"][-2:])
        if data["proposal"]:
            await screen("pult/decide", what="revert")

        screen.events.clear()
        await settings({"agent": "claude", "model": "opus"})
        await screen("pult/get")
        ok("an open screen hears of new settings", "changed" in screen.events, screen.events)
        ok("the conversation outlives a restart", any(line["text"] == "which lamp?" for line in (await screen("pult/get"))["talk"]))
        screen.events.clear()
        data = await screen("pult/get")
        await screen("pult/save", layout=start["current"]["layout"], base=data["revision"])
        await screen("pult/get")
        ok("and of changes after them", "changed" in screen.events, screen.events)

        now = await screen("pult/get")
        await screen("pult/save", layout=first, base=now["revision"])
        now = await screen("pult/get")
        others = [await Screen.open(session, admin) for _ in range(6)]
        answers = await asyncio.gather(*(one("pult/decide", what="undo", seen=now["seen"]) for one in others))
        ok("undo on several screens at once goes back one version", (await screen("pult/get"))["versions"] == now["versions"] - 1 and sum(answer is None for answer in answers) == 1, answers)
        await asyncio.gather(*(one("pult/decide", what="revert") for one in others))
        told = subprocess.run(["docker", "logs", "pult-test"], capture_output=True, text=True)
        ok("the conversation is saved whoever speaks at once", "not saved: [Errno 2]" not in told.stdout + told.stderr)
        for one in others:
            await one.socket.close()

        [entry] = await screen("config_entries/get", domain="pult")
        await screen("config_entries/disable", entry_id=entry["entry_id"], disabled_by="user")
        off = [await screen(f"pult/{kind}", **more) for kind, more in (
            ("get", {}), ("ask", {"text": "hello"}), ("stop", {}), ("decide", {"what": "keep"}), ("save", {"layout": {}}))]
        ok("while Pult is off every command says so", all(a.get("message") == "Pult is not set up" for a in off), off)
        await screen("config_entries/disable", entry_id=entry["entry_id"], disabled_by=None)

        await screen("pult/ask", text="hello")
        data = await settled()
        ok("a request with no AI does not block the rest", not data["ai"] and not data["busy"] and data["talk"][-1]["who"] == "error", data["talk"][-1:])
    sys.exit(bool(failed))


if __name__ == "__main__":
    asyncio.run(main())
