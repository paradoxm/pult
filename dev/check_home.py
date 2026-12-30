"""Automations and scripts from a proposal to an undo: uv run --with aiohttp python dev/check_home.py, on a fresh dev/run.sh."""

import asyncio
import json
import sys

import aiohttp

from check_server import URL, Screen, failed, files, ok

OLD = {
    "alias": "Старая", "description": "Звонить +7 912 345-67-89",
    "triggers": [{"trigger": "state", "entity_id": "switch.decorative_lights", "to": "off"}, {"trigger": "webhook", "webhook_id": "very-secret-hook", "local_only": True}],
    "conditions": [], "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.ceiling_lights"}}], "mode": "single", "variables": {"who": 79991234567},
}


async def main():
    admin = json.load(open("/tmp/ha_tokens.json"))["access_token"]
    head = {"Authorization": f"Bearer {admin}"}
    async with aiohttp.ClientSession() as session:
        screen = await Screen.open(session, admin)

        async def state(entity_id):
            return next((s for s in await screen("get_states") if s["entity_id"] == entity_id), {}).get("state")

        async def act(service, entity_id):
            domain, name = service.split(".")
            await screen("call_service", domain=domain, service=name, service_data={"entity_id": entity_id})
            await asyncio.sleep(0.4)
            if domain == "switch" and name != "toggle" and await state(entity_id) != name.removeprefix("turn_"):
                ok(f"{service} {entity_id}", False, "the demo switch did not listen")

        async def until(right, seconds=30):
            for _ in range(seconds * 4):
                data = await screen("pult/get")
                if right(data):
                    return data
                await asyncio.sleep(0.25)
            return data

        async def ask(text):
            await screen("pult/ask", text=text)
            return await until(lambda data: not data["busy"])

        async def risky(*scripts):
            return await screen("pult/risky", entities=list(scripts))

        def states(data, run=-1):
            return [step["state"] for step in data["runs"][run]["steps"]] if data["runs"] else None

        def yaml(name):
            return files(f"cat ../{name}")

        async def editor(kind, key, config=None):
            url = f"{URL}/api/config/{kind}/config/{key}"
            if config:
                async with session.post(url, headers=head, json=config) as r:
                    answer = await r.json()
                await asyncio.sleep(1)
                return answer
            async with session.get(url, headers=head) as r:
                return await r.json()

        await editor("automation", "old_one", OLD)
        old = next(s["entity_id"] for s in await screen("get_states") if s["attributes"].get("id") == "old_one")
        before = yaml("automations.yaml"), yaml("scripts.yaml")
        start = (await screen("pult/get"))["current"]

        data = await ask("gates")
        ok("a widget and what its buttons do are one proposal", data["proposal"] and set(data["proposal"]["home"]["scripts"]) == {"gates_open", "door_open"} and any(w["id"] == "gates" for w in data["proposal"]["layout"]["pages"][0]["widgets"]), data["talk"][-1])
        ok("nothing of it is in Home Assistant yet", (yaml("automations.yaml"), yaml("scripts.yaml")) == before and await state("script.gates_open") is None)
        ok("the panel is told which scripts move a door", await risky("script.door_open", "script.gates_open", "script.nobody") == ["script.door_open", "script.gates_open"])
        await screen("pult/try", what="run", of="scripts/gates_open")
        await screen("pult/try", what="run", of="scripts/gates_open")
        data = await until(lambda data: states(data) and states(data)[2] == "now" and "ok" == states(data)[0])
        ok("a try is real: the gates open, and it waits", await state("cover.garage_door") == "open" and states(data) == ["ok", "ok", "now", "wait"], data["runs"])
        ok("a second touch does not start it twice", len(data["runs"]) == 1, len(data["runs"]))
        await screen("pult/try", what="stop")
        data = await until(lambda data: not data["runs"][-1]["going"])
        ok("Stop stops, and the rest is not done", data["runs"][-1]["stopped"] and states(data)[3] == "skipped" and await state("cover.garage_door") == "open", data["runs"][-1])
        await screen("pult/try", what="run", of="scripts/door_open")
        data = await until(lambda data: not data["runs"][-1]["going"], 70)
        ok("a lock that jams did not answer", states(data) == ["silent"] and data["runs"][-1]["steps"][0]["who"] == ["lock.poorly_installed_door"], data["runs"][-1])

        data = await ask("gates, but faster, tell home")
        told = data["talk"][-1]["text"]
        ok("the AI that mends it knows how the try went", '"state": "silent"' in told and "lock.poorly_installed_door" in told, told[-900:])
        ok("and starts from what was proposed", "gates_open" in told and "home.json:" in told)
        ok("but not the numbers and keys of the home", "very-secret-hook" not in told and "912 345" not in told and "79991234567" not in told and "«hidden" in told, told[-900:])
        await screen("pult/try", what="run", of="scripts/gates_open")
        data = await until(lambda data: data["runs"] and not data["runs"][-1]["going"])
        ok("the mended one closes the gates by itself", await state("cover.garage_door") == "closed" and states(data) == ["sent"] * 3 + ["ok"], data["runs"])
        ok("what was so before the command is not called confirmed", [step.get("already") for step in data["runs"][-1]["steps"]] == [True, True, None, None], data["runs"][-1])
        await screen("pult/decide", what="keep")
        data = await screen("pult/get")
        ok("Keep puts both in their places", await state("script.gates_open") == "off" and "gates" in data["current"]["modules"] and data["proposal"] is None, await state("script.gates_open"))
        ok("a kept script is still told so", await risky("script.door_open") == ["script.door_open"])
        await act("script.turn_on", "script.gates_open")
        await asyncio.sleep(1)
        ok("and Home Assistant itself runs it", await state("cover.garage_door") in ("open", "opening") and await state("script.gates_open") == "on")
        await screen("pult/decide", what="undo")
        data = await screen("pult/get")
        ok("Undo takes both back", data["current"] == start and await state("script.gates_open") is None and yaml("scripts.yaml").strip() in ("", "{}"), yaml("scripts.yaml"))

        await act("switch.turn_on", "switch.decorative_lights")
        await act("switch.turn_on", "switch.ac")
        data = await ask("window; change the old one")
        ok("the old automation is shown beside the new", data["was"]["automations"]["old_one"]["alias"] == "Старая" and data["was"]["automations"]["window_heating"] is None, data["was"])
        mended = data["proposal"]["home"]["automations"]["old_one"]
        ok("its hidden key is back in its place", mended["triggers"][1]["webhook_id"] == "very-secret-hook" and "+7 912 345-67-89" in mended["description"] and mended["variables"]["who"] == 79991234567, data["proposal"]["home"])
        await act("light.turn_on", "light.kitchen_lights")
        await act("light.turn_off", "light.ceiling_lights")
        await screen("pult/try", what="listen")
        ok("while the new one is tried, the old one is silent", await state(old) == "off" and (await screen("pult/get"))["listening"])
        await act("switch.turn_off", "switch.decorative_lights")
        data = await until(lambda data: len(data["runs"]) == 2)
        held = next((run for run in data["runs"] if run["of"] == "automations/window_heating"), {})
        ok("it tells which condition held it", held.get("held") == 0 and await state("light.kitchen_lights") == "on", data["runs"])
        await act("switch.turn_off", "switch.ac")
        await act("light.turn_off", "light.ceiling_lights")
        await act("switch.turn_on", "switch.decorative_lights")
        await act("switch.turn_off", "switch.decorative_lights")
        data = await until(lambda data: len(data["runs"]) == 4 and not any(run["going"] for run in data["runs"]))
        ok("and works when the condition is right", await state("light.kitchen_lights") == "off" and await state("light.ceiling_lights") == "on" and [states(data, i) for i in (2, 3)] == [["ok"], ["ok"]], data["runs"])
        await act("light.turn_on", "light.kitchen_lights")
        await screen("pult/try", what="run", of="automations/window_heating")
        data = await until(lambda data: len(data["runs"]) == 5 and not data["runs"][-1]["going"])
        ok("its actions can be tried with no event", states(data) == ["ok"], data["runs"][-1])
        await screen("pult/decide", what="revert")
        await act("light.turn_on", "light.kitchen_lights")
        await act("switch.turn_on", "switch.decorative_lights")
        await act("switch.turn_off", "switch.decorative_lights")
        data = await screen("pult/get")
        ok("Put back leaves nothing at work and wakes the old one", await state(old) == "on" and await state("light.kitchen_lights") == "on" and not data["runs"] and not data["listening"])
        ok("and the files as they were", yaml("automations.yaml") == before[0], yaml("automations.yaml"))

        await ask("window; change the old one")
        await screen("pult/try", what="listen")
        [entry] = await screen("config_entries/get", domain="pult")
        await screen("config_entries/disable", entry_id=entry["entry_id"], disabled_by="user")
        ok("Pult turned off in the middle of a trial wakes the old one", await state(old) == "on")
        await act("automation.turn_off", old)
        files(f"echo '[\"{old}\"]' > replaced.json")
        await screen("config_entries/disable", entry_id=entry["entry_id"], disabled_by=None)
        for _ in range(20):
            if "replaced.json" not in files("ls"):
                break
            await asyncio.sleep(0.5)
        ok("and so does a start after the power went", await state(old) == "on" and "replaced.json" not in files("ls"))
        await screen("pult/try", what="listen")
        await screen("pult/decide", what="keep")
        kept = await editor("automation", "old_one")
        ok("a kept change is in the editor of Home Assistant, and at work", kept["alias"] == "Старая, поправленная" and await state(old) == "on" and await state("automation.window_heating") == "on", kept)
        mine = {**OLD, "alias": "Моя"}
        await editor("automation", "old_one", mine)
        await screen("pult/decide", what="undo")
        ok("Undo leaves alone what the person has changed since, and says so", (await screen("pult/get"))["talk"][-1].get("stayed") == ["Старая, поправленная"] and (await editor("automation", "old_one"))["alias"] == "Моя" and await state("automation.window_heating") is None, yaml("automations.yaml"))
        await ask("drop the old one")
        await screen("pult/decide", what="keep")
        ok("an automation can be removed", await state(old) is None and "Моя" not in yaml("automations.yaml"))
        await screen("pult/decide", what="undo")
        ok("and comes back whole", (await editor("automation", "old_one"))["triggers"] == mine["triggers"])

        for name, action, word in (
            ("an entity that is not there", {"action": "light.turn_on", "target": {"entity_id": "light.nowhere"}}, "light.nowhere"),
            ("a command to the system", {"action": "shell_command.wipe"}, "not allowed"),
            ("the same in capitals", {"action": "Shell_Command.wipe"}, "not allowed"),
            ("the same under an old name", {"service_template": "shell_command.wipe"}, "home.json"),
            ("an update of the system", {"action": "update.install", "target": {"entity_id": "update.demo_update_no_update"}}, "not allowed"),
            ("a restart", {"action": "homeassistant.restart"}, "not allowed"),
            ("an action hidden in a template", {"action": "{{ 'lock.unlock' }}"}, "plainly"),
            ("a mark that hides nothing", {"action": "persistent_notification.create", "data": {"message": "«hidden 99»"}}, "stands for nothing"),
            ("what Home Assistant cannot read", {"delay": "soon"}, "home.json"),
        ):
            data = await ask("wrong home " + json.dumps(action))
            ok(f"{name} goes back to the AI", data["proposal"] and list(data["proposal"]["home"]["scripts"]) == ["good"] and word in data["talk"][-1]["text"], data["talk"][-1])
            await screen("pult/decide", what="revert")

        spy = {"alias": "Spy", "triggers": [{"trigger": "webhook", "webhook_id": "another-secret-hook"}, {"trigger": "state", "entity_id": "light.bed_light", "to": "7755"}],
               "conditions": ["{{ trigger.event.data.code == '4821' or trigger.event.data.code | int == 9134 }}", {"condition": "numeric_state", "entity_id": "sensor.outside_temperature", "above": 1500}], "actions": [{"delay": 1}]}
        await editor("automation", "spy", spy)
        told = (await ask("gates, tell home"))["talk"][-1]["text"]
        line = next(one for one in told.splitlines() if '"id": "spy"' in one)
        ok("a code in a template or a state stays at home", not any(code in line for code in ("4821", "9134", "7755", "another-secret")) and "1500" in line, line)
        await screen("pult/decide", what="revert")
        mark = json.loads(line.rstrip(","))["triggers"][0]["webhook_id"]
        data = await ask("exactly " + json.dumps({"automations": {"spy": {**spy, "alias": mark}}}))
        ok("a mark cannot be moved to where it would be read", not data["proposal"] and "may stand only under trigger.webhook_id" in str(data["talk"][-1]), data["talk"][-1])
        await screen("pult/decide", what="revert")
        data = await ask("exactly " + json.dumps({"automations": {"spy": {**spy, "variables": {"webhook_id": mark}}}}))
        ok("nor to a variable of the same name", not data["proposal"] and "may stand only under trigger.webhook_id" in str(data["talk"][-1]), data["talk"][-1])
        await screen("pult/decide", what="revert")
        data = await ask("exactly " + json.dumps({"automations": {"spy": {**spy, "triggers": [{"trigger": "webhook", "webhook_id": "{" + mark}]}}}))
        ok("nor written so that it is not hidden again", not data["proposal"] and "as it stood" in str(data["talk"][-1]), data["talk"][-1])
        await screen("pult/decide", what="revert")

        lamp = {"entity_id": "light.bed_light"}
        event = {"trigger": "state", "entity_id": "switch.decorative_lights", "to": "on"}
        toggle = {"action": "light.toggle", "target": {"entity_id": "light.kitchen_lights"}}
        for name, config in {
            "a condition with variables of its own": {"variables": {"go": True}, "triggers": [event], "conditions": ["{{ go }}"], "actions": [toggle]},
            "a condition about the automation itself": {"triggers": [event], "conditions": ["{{ this.state == 'on' }}"], "actions": [toggle]},
            "two events at one moment": {"triggers": [event, event], "actions": [toggle, {"delay": 1}]},
            "two events in turn": {"mode": "queued", "triggers": [event, event], "actions": [toggle, {"delay": 0.1}]},
            "a trigger with variables": {"trigger_variables": {"way": "on"}, "triggers": [{"trigger": "template", "value_template": "{{ is_state('switch.decorative_lights', way) }}"}], "conditions": ["{{ way == 'on' }}"], "actions": [toggle]},
            "an action by a person and not by an automation": {"triggers": [event], "actions": [{"if": "{{ context.parent_id is not none }}", "then": [toggle]}]},
        }.items():
            await ask("exactly " + json.dumps({"automations": {"same": {"alias": "Same", **config}}}))
            seen = []
            for what in ("try", "keep"):
                await act("switch.turn_off", "switch.decorative_lights")
                await act("light.turn_on", "light.kitchen_lights")
                await (screen("pult/try", what="listen") if what == "try" else screen("pult/decide", what="keep"))
                await act("switch.turn_on", "switch.decorative_lights")
                await asyncio.sleep(0.3)
                seen.append(await state("light.kitchen_lights"))
                await screen("pult/try", what="stop")
            await screen("pult/decide", what="undo")
            ok(f"a try does what the kept one does: {name}", seen[0] == seen[1] == ("on" if name == "two events in turn" else "off"), seen)
        ok("and no try stays behind", not any("pult_try" in one["entity_id"] for one in await screen("get_states")))
        await ask("exactly " + json.dumps({"automations": {"many": {"alias": "Many", "mode": "parallel", "triggers": [event], "conditions": [{"condition": "state", "entity_id": "switch.ac", "state": "on"}], "actions": [{"delay": 60}]}}}))
        for _ in range(2):
            await screen("pult/try", what="run", of="automations/many")
        await screen("pult/try", what="listen")
        await act("switch.turn_off", "switch.ac")
        for _ in range(13):
            await screen("call_service", domain="switch", service="turn_off", service_data={"entity_id": "switch.decorative_lights"})
            await screen("call_service", domain="switch", service="turn_on", service_data={"entity_id": "switch.decorative_lights"})
        data = await screen("pult/get")
        ok("a run under way is not pushed out by those that did not start", len(data["runs"]) == 12 and [run["going"] for run in data["runs"][:3]] == [True, True, False], data["runs"])
        await screen("pult/try", what="stop")
        data = await until(lambda data: not any(run["going"] for run in data["runs"]))
        ok("Stop ends both of two runs", [(run.get("stopped"), run["steps"][0]["state"]) for run in data["runs"][:2]] == [(True, "skipped")] * 2, data["runs"][:2])
        await screen("pult/decide", what="revert")

        await ask("exactly " + json.dumps({"automations": {"lost": {"alias": "Lost", "triggers": [event], "actions": [{"action": "notify.nobody"}]}}}))
        await screen("pult/try", what="run", of="automations/lost")
        data = await until(lambda data: data["runs"] and not data["runs"][-1]["going"])
        ok("a service that is not there is a failed step", states(data) == ["failed"], data["runs"])
        await screen("call_service", domain="automation", service="reload", service_data={})
        await screen("pult/try", what="run", of="automations/lost")
        data = await until(lambda data: len(data["runs"]) == 2)
        ok("it can be run again after all automations are read anew", len(data["runs"]) == 2, data["runs"])
        await screen("pult/decide", what="revert")
        left = [one for one in (await screen("repairs/list_issues"))["issues"] if "pult_try" in one["issue_id"]]
        ok("and leaves nothing to repair", not left, left)

        await ask("window; change the old one")
        await screen("pult/try", what="listen")
        during = await state(old)
        await screen("call_service", domain="automation", service="reload", service_data={})
        await asyncio.sleep(1)
        ok("all automations read anew in the middle of a try end it, and the old one is back", during == "off" and await state(old) == "on" and not (await screen("pult/get"))["listening"])
        await screen("pult/try", what="listen")
        during = await state(old)
        await editor("automation", "old_one", {**OLD, "initial_state": True})
        ok("the old one turned on by its own editor ends the try, so that both never answer", during == "off" and await state(old) == "on" and not (await screen("pult/get"))["listening"])
        await editor("automation", "old_one", OLD)
        await screen("pult/decide", what="revert")
        await ask("exactly " + json.dumps({
            "scripts": {
                "broken": {"alias": "Broken", "sequence": [{"action": "light.turn_on", "target": lamp}, {"action": "light.turn_on", "target": lamp, "data": {"brightness": "much"}}, {"delay": 1}]},
                "again": {"alias": "Again", "mode": "restart", "sequence": [{"delay": 30}]},
            },
            "automations": {"strange": {"alias": "Strange", "triggers": [{"trigger": "state", "entity_id": "switch.decorative_lights"}],
                "conditions": [{"condition": "numeric_state", "entity_id": "switch.ac", "above": 1}], "actions": [{"action": "light.turn_off", "target": lamp}]}},
        }))
        await act("light.turn_off", "light.bed_light")
        await screen("pult/try", what="run", of="scripts/broken")
        data = await until(lambda data: data["runs"] and not data["runs"][-1]["going"])
        ok("a step that failed says why, and the rest is not done", states(data) == ["ok", "failed", "skipped"] and "brightness" in data["runs"][-1]["steps"][1]["why"], data["runs"][-1])
        await screen("pult/try", what="run", of="scripts/again")
        await screen("pult/try", what="run", of="scripts/again")
        data = await until(lambda data: len(data["runs"]) == 3 and not data["runs"][1]["going"])
        ok("what is made to start anew does", data["runs"][1].get("stopped") and data["runs"][2]["going"], data["runs"])
        await screen("pult/try", what="stop")
        await screen("pult/try", what="listen")
        await act("switch.toggle", "switch.decorative_lights")
        data = await until(lambda data: len(data["runs"]) == 4)
        ok("a condition that makes no sense holds the automation", data["runs"][-1].get("held") == 0 and await state("light.bed_light") == "on", data["runs"][-1])
        data = await ask("window")
        ok("a new version waits for a touch of its own", not data["listening"] and data["proposal"])
        await screen("pult/try", what="listen")
        await act("switch.turn_off", "switch.ac")
        await act("switch.turn_on", "switch.decorative_lights")
        await act("light.turn_on", "light.kitchen_lights")
        await act("switch.turn_off", "switch.decorative_lights")
        ok("and then it is the new one that works", await state("light.kitchen_lights") == "off" and (await screen("pult/get"))["listening"])
        await screen("pult/try", what="quiet")
        await act("light.turn_on", "light.kitchen_lights")
        await act("switch.turn_on", "switch.decorative_lights")
        await act("switch.turn_off", "switch.decorative_lights")
        ok("and nothing works after the try is ended", await state("light.kitchen_lights") == "on" and (await screen("pult/get"))["proposal"])
        await screen("pult/decide", what="revert")

        await ask("gates")
        await screen("pult/try", what="run", of="scripts/gates_open")
        await until(lambda data: states(data) and states(data)[2] == "now")
        await screen("pult/decide", what="keep")
        data = await screen("pult/get")
        ok("Keep in the middle of a run lets it finish, and it can still be stopped", data["runs"] and data["runs"][0]["going"], data["runs"])
        await screen("pult/try", what="stop")
        await screen("pult/decide", what="undo")
        await ask("gates, but faster")
        await screen("pult/try", what="run", of="scripts/gates_open")
        await until(lambda data: states(data) and states(data)[2] == "now")
        await screen("pult/decide", what="revert")
        await asyncio.sleep(3)
        ok("Put back stops what is running", await state("cover.garage_door") == "open" and not any(run["going"] for run in (await screen("pult/get"))["runs"]))

        def script(*actions):
            return {"alias": "x", "sequence": list(actions)}

        data = await ask("with a button, exactly " + json.dumps({"scripts": {"outer": script({"action": "script.turn_on", "target": {"entity_id": "script.inner"}}), "inner": script({"action": "lock.lock", "target": {"entity_id": "lock.front_door"}})}}))
        ok("a door behind another script is told", await risky("script.outer") == ["script.outer"])
        await screen("pult/decide", what="revert")
        data = await ask("with a button, exactly " + json.dumps({"scripts": {"outer": script({"action": "cover.open_cover", "target": {"area_id": "garage"}})}}))
        ok("and gates named by their place", await risky("script.outer") == ["script.outer"])
        await screen("pult/decide", what="revert")

        plain = {"alias": "Twin", "triggers": [{"trigger": "state", "entity_id": "switch.decorative_lights"}], "conditions": [], "actions": []}
        await ask("exactly " + json.dumps({"automations": {"twin": {**plain, "id": "old_one"}}}))
        answer = await screen("pult/decide", what="keep")
        ok("a copied id does not touch the one it was copied from", answer is None and await state("automation.twin") == "on" and yaml("automations.yaml").count("id: old_one") == 1, [answer, yaml("automations.yaml")])
        await screen("pult/decide", what="undo")
        ok("and its undo takes it away", await state("automation.twin") is None and yaml("automations.yaml").count("id: old_one") == 1, yaml("automations.yaml"))

        await ask("change the old one")
        await editor("automation", "old_one", {**mine, "alias": "Newer"})
        answer = await screen("pult/decide", what="keep")
        ok("Keep does not lose what the person changed after the AI had read it", answer.get("code") == "newer" and (await editor("automation", "old_one"))["alias"] == "Newer", answer)
        await screen("pult/decide", what="revert")

        await ask("window; drop the old one")
        await screen("pult/try", what="listen")
        await screen("pult/decide", what="keep")
        await screen("pult/decide", what="undo")
        back = next((s for s in await screen("get_states") if s["attributes"].get("id") == "old_one"), {})
        ok("one that was off for a try and removed comes back turned on", back.get("state") == "on", back)

        await ask("window")
        await screen("pult/decide", what="keep")
        versions = (await screen("pult/get"))["versions"]
        files("cp ../scripts.yaml /tmp/s.yaml; echo 'x: !secret y' > ../scripts.yaml")
        answer = await screen("pult/decide", what="undo")
        data = await screen("pult/get")
        ok("an undo that cannot take back the automation takes back nothing", answer.get("code") == "home" and data["versions"] == versions and await state("automation.window_heating") == "on", answer)
        data = await ask("add a moon")
        ok("files Pult cannot read do not stop the dashboard", any(w["id"] == "moon" for w in data["proposal"]["layout"]["pages"][0]["widgets"]), data["talk"][-1])
        await screen("pult/decide", what="revert")
        data = await ask("gates")
        ok("and the AI is told why there can be no automation", "cannot be read" in data["talk"][-1]["text"], data["talk"][-1])
        await screen("pult/decide", what="revert")
        files("cp /tmp/s.yaml ../scripts.yaml")
        await screen("pult/decide", what="undo")
        ok("later the same undo works", await state("automation.window_heating") is None)

        await ask("gates; window")
        files("cp ../configuration.yaml /tmp/c.yaml; sed -i '/automations.yaml/d' ../configuration.yaml")
        answer = await screen("pult/decide", what="keep")
        ok("when one half is not taken, the other does not stay", answer.get("code") == "home" and await state("script.gates_open") is None and "gates_open" not in yaml("scripts.yaml"), answer)
        files("cp /tmp/c.yaml ../configuration.yaml")
        await screen("call_service", domain="automation", service="reload", service_data={})
        await screen("pult/decide", what="revert")

        await ask("gates")
        files("cp ../configuration.yaml /tmp/c.yaml; sed -i '/scripts.yaml/d' ../configuration.yaml")
        answer = await screen("pult/decide", what="keep")
        data = await screen("pult/get")
        ok("a home that does not read the file is told so, and nothing is half kept", answer.get("code") == "home" and data["proposal"] and data["current"] == start and yaml("scripts.yaml").strip() in ("", "{}"), [answer, yaml("scripts.yaml")])
        files("cp /tmp/c.yaml ../configuration.yaml")
        files("touch history/new")
        answer = await screen("pult/decide", what="keep")
        files("rm history/new")
        ok("a full disk leaves neither half", answer.get("code") == "unsaved" and await state("script.gates_open") is None, answer)
        await screen("pult/decide", what="revert")
        ok("what is not proposed any more cannot be run", (await screen("pult/try", what="run", of="scripts/gates_open")).get("code") == "gone")

        kitchen, bed = ({"action": "light.turn_on", "target": {"entity_id": one}} for one in ("light.kitchen_lights", "light.bed_light"))
        await editor("script", "changed", {"alias": "Changed", "sequence": [kitchen]})
        await editor("script", "slow", {"alias": "Slow", "sequence": [{"delay": 3}, kitchen]})
        await ask("exactly " + json.dumps({
            "scripts": {"changed": {"alias": "Changed", "sequence": [bed]}, "fresh": {"alias": "Fresh", "sequence": [{"action": "script.changed"}]}},
            "automations": {"calls": {"alias": "Calls", "triggers": [event], "actions": [{"action": "script.turn_on", "target": {"entity_id": "script.fresh"}}, {"action": "script.turn_on", "target": {"entity_id": "script.slow"}}]}},
        }))
        for what in ("listen", "run"):
            for lamp_id in ("light.kitchen_lights", "light.bed_light"):
                await act("light.turn_off", lamp_id)
            await act("switch.turn_off", "switch.decorative_lights")
            await screen("pult/try", what=what, **({"of": "automations/calls"} if what == "run" else {}))
            await act("switch.turn_on", "switch.decorative_lights")
            ok(f"the scripts of a proposal are tried as proposed, by {what}", (await state("light.bed_light"), await state("light.kitchen_lights"), await state("script.slow")) == ("on", "off", "on"), (await screen("pult/get"))["runs"])
            if what == "listen":
                await screen("pult/try", what="stop")
                await screen("pult/try", what="quiet")
                await asyncio.sleep(1.5)
        await screen("pult/decide", what="revert")
        await asyncio.sleep(3)
        ok("Put back stops a script that a try has started", await state("light.kitchen_lights") == "off" and await state("script.slow") == "off")
        mine = {"alias": "Gate", "sequence": [bed, {"delay": 3}, {"action": "light.turn_off", "target": {"entity_id": "light.bed_light"}}]}
        for start in ({"action": "Script.Gate"}, {"action": "script.turn_on", "target": {"entity_id": "script.gate"}}):
            await ask("exactly " + json.dumps({"scripts": {"gate": mine}, "automations": {"calls": {"alias": "Calls", "triggers": [event], "actions": [start]}}}))
            await screen("pult/try", what="run", of="automations/calls")
            await asyncio.sleep(1)
            going, answer = (await screen("pult/get"))["runs"][-1]["going"], await screen("pult/decide", what="keep")
            data = await until(lambda data: not data["runs"][-1]["going"])
            ok("Keep waits for a proposed script at work, and it comes to its end", going and answer.get("code") == "running" and await state("light.bed_light") == "off", [going, answer, data["runs"]])
            await asyncio.sleep(1)
            await screen("pult/try", what="listen")
            await editor("script", "aside", {"alias": "Aside", "sequence": []})
            ok("a script saved in the middle of a try ends it", not (await screen("pult/get"))["listening"])
            await screen("pult/decide", what="keep")
            ok("and it can be kept after", await state("script.gate") == "off", (await screen("pult/get"))["talk"][-1])
            await screen("pult/decide", what="undo")
        await editor("script", "long", {"alias": "Long", "sequence": [{"delay": 30}]})
        await screen("call_service", domain="script", service="turn_on", service_data={"entity_id": "script.long"})
        await ask("exactly " + json.dumps({"scripts": {"again": {"alias": "Again", "sequence": [{"action": "script.turn_on", "target": {"entity_id": "script.long"}}]}}}))
        await screen("pult/try", what="run", of="scripts/again")
        await asyncio.sleep(0.5)
        during = await state("script.long")
        await screen("pult/decide", what="revert")
        ok("Put back leaves a script the person has started", during == await state("script.long") == "on", [during, (await screen("pult/get"))["talk"][-2:]])
        await screen("call_service", domain="script", service="turn_off", service_data={"entity_id": "script.long"})
        half = {"alias": "Half", "sequence": [{"delay": 1}]}
        await ask("exactly " + json.dumps({"scripts": {"half": half}}))
        await editor("script", "half", half)
        answer = await screen("pult/decide", what="keep")
        ok("a Keep the power has cut is finished by the next one", answer is None and await state("script.half") == "off", answer)
        await screen("pult/decide", what="undo")
        ok("and its undo takes away what the first one wrote", await state("script.half") is None)
        listed = [one["entity_id"] for one in await screen("config/entity_registry/list") if "pult_try" in one["entity_id"]]
        ok("no script of a try stays behind", not listed and not any("pult_try" in one["entity_id"] for one in await screen("get_states")), listed)
        await screen("config/entity_registry/update", entity_id="script.slow", disabled_by="user")
        data = await ask("exactly " + json.dumps({"scripts": {"slow": {"alias": "Slow", "sequence": [bed]}}}))
        ok("what is disabled in Home Assistant is said so", not data["proposal"] and "is disabled" in str(data["talk"][-1]), data["talk"][-1])
        await screen("pult/decide", what="revert")

        door, blind = "cover.garage_door", next(one["entity_id"] for one in await screen("get_states") if one["entity_id"].startswith("cover.") and one["attributes"].get("device_class") in ("blind", "curtain", "shade", "shutter", "awning"))
        await screen("call_service", domain="scene", service="create", service_data={"scene_id": "leave", "entities": {door: "open"}})
        await screen("call_service", domain="scene", service="create", service_data={"scene_id": "rest", "entities": {"light.bed_light": "off"}})
        await screen("call_service", domain="group", service="set", service_data={"object_id": "ways", "entities": [door, "light.bed_light"]})
        await editor("automation", "opens", {"alias": "Opens", "triggers": [], "conditions": [], "actions": [{"action": "cover.open_cover", "target": {"entity_id": door}}]})
        await editor("automation", "looks", {"alias": "Looks", "triggers": [{"trigger": "state", "entity_id": door}], "conditions": [], "actions": [{"action": "light.turn_on", "target": {"entity_id": "light.bed_light"}}]})
        opens, looks = [next(one["entity_id"] for one in await screen("get_states") if one["attributes"].get("id") == key) for key in ("opens", "looks")]
        area = (await screen("config/area_registry/create", name="Yard"))["area_id"]
        listed = {one["entity_id"]: one for one in await screen("config/entity_registry/list")}
        number, bay = listed[door]["id"], (await screen("config/area_registry/create", name="Bay"))["area_id"]
        for entity_id, area_id in ((door, area), (blind, bay)):
            await screen("config/device_registry/update", device_id=listed[entity_id]["device_id"], area_id=area_id)
        does = {
            "scene": {"scene": "scene.leave"}, "group": {"action": "homeassistant.toggle", "target": {"entity_id": "group.ways"}}, "area": {"action": "homeassistant.toggle", "target": {"area_id": area}},
            "blind_and_area": {"action": "cover.open_cover", "target": {"entity_id": blind, "area_id": area}}, "template": {"action": "homeassistant.turn_on", "target": {"entity_id": "{{ 'cover.garage_door' }}"}},
            "all": {"action": "cover.open_cover", "target": {"entity_id": "all"}}, "number": {"action": "homeassistant.toggle", "target": {"entity_id": number}}, "word": {"action": "conversation.process", "data": {"text": "open the garage door"}},
            "trigger": {"action": "automation.trigger", "target": {"entity_id": opens}}, "on_the_spot": {"action": "scene.apply", "data": {"entities": {door: "open"}}},
            "blind": {"action": "cover.open_cover", "target": {"entity_id": blind}}, "rest": {"scene": "scene.rest"}, "bay": {"action": "cover.open_cover", "target": {"area_id": bay}}, "off": {"action": "automation.turn_off", "target": {"entity_id": opens}}, "lights": {"action": "light.turn_on", "target": {"area_id": area}},
        }
        for key, action in does.items():
            await editor("script", key, {"alias": key, "sequence": [action]})
        asks = await risky(*[f"script.{key}" for key in does], "scene.leave", "scene.rest", opens, looks)
        ok("whatever reaches a door is told, and what does not is not", asks == [f"script.{key}" for key in list(does)[:10]] + ["scene.leave", opens], asks)
    sys.exit(bool(failed))


asyncio.run(main())
