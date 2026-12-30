"""Onboard the test Home Assistant and give the demo devices floors and areas."""

import asyncio
import json
import os
import sys

import aiohttp

ENGLISH = os.environ.get("PULT_LANG") == "en"
URL = "http://127.0.0.1:8124"


async def main():
    async with aiohttp.ClientSession() as s:
        body = {"client_id": URL + "/", "name": "Test", "username": "test", "password": "test-only", "language": "en" if ENGLISH else "ru"}
        async with s.post(URL + "/api/onboarding/users", json=body) as r:
            code = (await r.json())["auth_code"]
        form = {"client_id": URL + "/", "grant_type": "authorization_code", "code": code}
        async with s.post(URL + "/auth/token", data=form) as r:
            tokens = await r.json()
        head = {"Authorization": f"Bearer {tokens['access_token']}"}
        for step in ("core_config", "analytics"):
            await s.post(f"{URL}/api/onboarding/{step}", headers=head, json={})
        await s.post(f"{URL}/api/onboarding/integration", headers=head, json={"client_id": URL + "/", "redirect_uri": URL + "/"})
        async with s.ws_connect(URL + "/api/websocket") as ws:
            await ws.receive_json()
            await ws.send_json({"type": "auth", "access_token": tokens["access_token"]})
            await ws.receive_json()
            n = 0

            async def call(**k):
                nonlocal n
                n += 1
                await ws.send_json({"id": n, **k})
                while (m := await ws.receive_json())["id"] != n:
                    pass
                return m.get("result") if m.get("success") else print(k, m)

            for _ in range(60):
                devices = {e["entity_id"]: e["device_id"] for e in await call(type="config/entity_registry/list")}
                entities = list(devices)
                if any(e.startswith("climate.") for e in entities):
                    break
                await asyncio.sleep(0.5)
            floors = [(await call(type="config/floor_registry/create", name=("Ground floor", "Upstairs")[i - 1] if ENGLISH else f"{i} этаж", level=i))["floor_id"] for i in (1, 2)]
            rooms = {"Гостиная": 0, "Кухня": 0, "Прихожая": 0, "Спальня": 1, "Детская": 1, "Кабинет": 1}
            if ENGLISH:
                rooms = {"Living Room": 0, "Open Kitchen": 0, "Porch": 0, "Bedroom": 1, "Nursery": 1, "Study": 1}
            lights = [e for e in entities if e.startswith("light.")]
            climates = [e for e in entities if e.startswith("climate.")]
            made = {a["name"]: a["area_id"] for a in await call(type="config/area_registry/list")}
            for room, floor in rooms.items():
                # Onboarding makes a few rooms of its own.
                if area := made.get(room):
                    await call(type="config/area_registry/update", area_id=area, floor_id=floors[floor])
                else:
                    area = (await call(type="config/area_registry/create", name=room, floor_id=floors[floor]))["area_id"]
                for pool in (lights, climates):
                    if pool:
                        await call(type="config/device_registry/update", device_id=devices[pool.pop(0)], area_id=area)
            # The last room has a thermometer and no heating.
            await call(type="config/device_registry/update", device_id=devices["sensor.outside_temperature"], area_id=area)
        flow = {"handler": "pult"}
        async with s.post(URL + "/api/config/config_entries/flow", headers=head, json=flow) as r:
            fid = (await r.json())["flow_id"]
        answer = {"url": "http://127.0.0.1:7690", "token": "test", "agent": "claude", "model": "opus"}
        async with s.post(f"{URL}/api/config/config_entries/flow/{fid}", headers=head, json={**answer, "token": "wrong"}) as r:
            print("wrong token:", (await r.json()).get("errors"))
        async with s.post(f"{URL}/api/config/config_entries/flow/{fid}", headers=head, json=answer) as r:
            print("entry:", (await r.json()).get("type"))
        # Until it has started, Home Assistant lets no automation hear an event.
        for _ in range(240):
            async with s.get(URL + "/api/config", headers=head) as r:
                if (await r.json())["state"] == "RUNNING":
                    break
            await asyncio.sleep(0.5)
        json.dump({**tokens, "hassUrl": URL, "clientId": URL + "/"}, open(sys.argv[1], "w"))


asyncio.run(main())
