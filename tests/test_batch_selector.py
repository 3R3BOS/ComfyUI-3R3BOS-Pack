# Developed by 3R3BOS
import asyncio
import importlib.util
import io
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1]))
import comfy.options
comfy.options.enable_args_parsing()
import nodes
import torch
from comfy_execution.graph import DynamicPrompt
from comfy_execution.graph_utils import ExecutionBlocker
from server import PromptServer

spec = importlib.util.spec_from_file_location("batch_selector", ROOT / "nodes/batch_selector.py")
batch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(batch)


class BatchTests(unittest.TestCase):
    def setUp(self):
        self.images = torch.rand((8, 32, 64, 3), dtype=torch.float16)
        self.select = batch.BatchSelector().select_batch

    def test_ranges(self):
        for mode, values, expected in [
            ("First", {}, [0]), ("Last", {}, [7]), ("Pass Through", {}, list(range(8))),
            ("Range", {"start":3, "end":6}, [2,3,4,5]), ("Range", {"start":5,"end":2}, [4,3,2,1]),
            ("Every N", {"start":2, "n":3}, [1,4,7]), ("Every N", {"start":8,"end":1,"n":2}, [7,5,3,1]),
        ]:
            with self.subTest(mode=mode):
                selected, rejected, indices, count = self.select(self.images, "9", mode, **values)
                self.assertEqual(batch.json.loads(indices), expected)
                self.assertEqual(count, len(expected))
                self.assertTrue(torch.equal(selected, self.images[expected]))
                self.assertEqual(selected.dtype, self.images.dtype)
                others = [i for i in range(8) if i not in expected]
                if others:
                    self.assertTrue(torch.equal(rejected, self.images[others]))
                else:
                    self.assertIsInstance(rejected, ExecutionBlocker)
                    self.assertIs(selected, self.images)

    def test_random(self):
        first = self.select(self.images, "1", "Random N", n=4, seed=123)
        second = self.select(self.images, "1", "Random N", n=4, seed=123)
        self.assertEqual(first[2],second[2])
        self.assertEqual(len(set(batch.json.loads(first[2]))),4)
        self.assertEqual(self.select(self.images,"1","Random N",n=100)[3],8)

    def test_optional_branches(self):
        graph = DynamicPrompt({"9":{"inputs":{"images":["7",0]}}, "10":{"inputs":{"images":["9",0]}}})
        selected, rejected, _, _ = self.select(self.images, "9", "First", dynprompt=graph)
        self.assertIsInstance(rejected, ExecutionBlocker)
        self.assertEqual(len(selected),1)
        self.assertEqual(self.select(self.images[:0],"9")[2:], ("[]",0))

    def test_previews(self):
        for channels in [1,3,4]:
            frame = torch.rand(176,640,channels,dtype=torch.bfloat16)
            thumb = Image.open(io.BytesIO(batch._preview(frame,False)))
            full = Image.open(io.BytesIO(batch._preview(frame,True)))
            self.assertEqual(thumb.size,(320,88))
            self.assertEqual(full.size,(640,176))
            self.assertEqual(full.mode,{1:"L",3:"RGB",4:"RGBA"}[channels])


class GalleryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client_id = "gallery-test"
        self.events = asyncio.Queue()
        self.loop = asyncio.get_running_loop()
        self.enterContext(patch.object(PromptServer,"instance",self,create=True))
        app = web.Application()
        app.router.add_post("/3r3bos/batch_selection",batch.selection_handler)
        app.router.add_get(r"/3r3bos/batch_preview/{session}/{index:\d+}",batch.preview_handler)
        self.http = TestClient(TestServer(app))
        await self.http.start_server()
        self.addAsyncCleanup(self.http.close)
        self.images = torch.rand((300,32,64,3))

    def send_sync(self, name, event, sid):
        self.assertEqual(sid,self.client_id)
        if name.endswith("-start"):
            self.loop.call_soon_threadsafe(self.events.put_nowait,event)

    async def start(self,mode):
        self.job = asyncio.create_task(asyncio.to_thread(batch.BatchSelector().select_batch,self.images,"4",mode))
        data = await asyncio.wait_for(self.events.get(),3)
        self.assertEqual(data["count"],300)
        return data["session"]

    async def answer(self,token,action,ids=None):
        async with self.http.post("/3r3bos/batch_selection", json={"session":token,"action":action,"selection":ids}) as r:
            return r.status

    async def asyncTearDown(self):
        for session in batch._sessions.values():
            session.cancelled = True
        if not self.job.done():
            with self.assertRaises(batch.mm.InterruptProcessingException):
                await self.job
        self.assertFalse(batch._sessions)

    async def test_manual(self):
        token = await self.start("Manual")
        self.assertEqual(await self.answer(token,"ping"),200)
        for ids in [[],[300],[-1],[1,1],[False],["2"]]:
            self.assertEqual(await self.answer(token,"confirm",ids),400)
        for i in range(300):
            async with self.http.get(f"/3r3bos/batch_preview/{token}/{i}") as r:
                self.assertEqual(r.status,200)
                self.assertEqual(r.content_type,"image/jpeg")
                await r.read()
        async with self.http.get(f"/3r3bos/batch_preview/{token}/25?full=1") as r:
            self.assertEqual(r.content_type,"image/png")
            await r.read()
        self.assertEqual(await self.answer(token,"confirm",[299,4,25]),200)
        selected, rejected, ids, count = await asyncio.wait_for(self.job,3)
        self.assertTrue(torch.equal(selected,self.images[[299,4,25]]))
        self.assertEqual((len(rejected),count),(297,3))
        self.assertEqual(batch.json.loads(ids),[299,4,25])
        self.assertEqual(await self.answer(token,"confirm",[0]),409)
        async with self.http.get(f"/3r3bos/batch_preview/{token}/25") as r:
            self.assertEqual(r.status,410)

    async def test_cancel(self):
        token = await self.start("Single")
        self.assertEqual(await self.answer(token,"confirm",[0,1]),400)
        self.assertEqual(await self.answer(token,"cancel"),200)
        with self.assertRaises(batch.mm.InterruptProcessingException):
            await self.job

    async def test_interrupt(self):
        await self.start("Multiple")
        batch.mm.interrupt_current_processing()
        with self.assertRaises(batch.mm.InterruptProcessingException):
            await asyncio.wait_for(self.job,2)

    async def test_disconnect(self):
        token = await self.start("Manual")
        batch._sessions[token].last_seen -= 100
        with self.assertRaises(batch.mm.InterruptProcessingException):
            await asyncio.wait_for(self.job,2)


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])

