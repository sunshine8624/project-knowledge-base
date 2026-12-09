import asyncio
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient
from openai import NotFoundError

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from main import app
from services.chunk_service import chunk_text
from services.embedding_service import generate_embeddings


class OfflineTokenizerTests(unittest.TestCase):
    def test_cold_process_tokenizes_chinese_without_network_or_existing_cache(self):
        environment = dict(os.environ)
        environment.pop("TIKTOKEN_CACHE_DIR", None)
        environment.pop("DATA_GYM_CACHE_DIR", None)
        script = """
from unittest.mock import patch
with patch('requests.get', side_effect=AssertionError('unexpected tokenizer download')):
    from services.chunk_service import count_tokens, sliding_window_chunk
    text = '桃园结义：刘备、关羽、张飞。' * 100
    assert count_tokens(text) > 500
    chunks = sliding_window_chunk(text, 100, 20)
    assert len(chunks) > 5
    assert '张飞' in chunks[-1]
"""
        result = subprocess.run([sys.executable, "-c", script], cwd=BACKEND, env=environment, capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)


class EmbeddingConcurrencyTests(unittest.IsolatedAsyncioTestCase):
    async def test_bounded_parallel_batches_keep_order_and_report_completed_counts(self):
        active = peak = 0
        progress = []

        async def handler(request):
            nonlocal active, peak
            batch = json.loads(request.content)["input"]
            active += 1
            peak = max(peak, active)
            try:
                await asyncio.sleep(0.04 if batch[0] == "0" else 0.01)
                return httpx.Response(200, json={"data": [{"index": i, "embedding": [float(value)]} for i, value in reversed(list(enumerate(batch)))], "model": "test", "object": "list"})
            finally:
                active -= 1

        with patch("config.OPENAI_API_KEY", "test-key"), patch("config.EMBEDDING_BATCH_SIZE", 2), patch("config.EMBEDDING_CONCURRENCY", 2), \
                patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            vectors = await generate_embeddings([str(i) for i in range(5)], on_progress=lambda done, total: progress.append((done, total)))
        self.assertEqual(vectors, [[float(i)] for i in range(5)])
        self.assertEqual(peak, 2)
        self.assertEqual(progress[-1], (5, 5))
        self.assertEqual([done for done, _ in progress], sorted(done for done, _ in progress))

    async def test_failed_batch_cancels_other_requests_and_preserves_api_error(self):
        cancelled = asyncio.Event()

        async def handler(request):
            if json.loads(request.content)["input"] == ["0"]:
                await asyncio.sleep(0.01)
                return httpx.Response(404, json={"error": {"code": "model_not_found", "message": "unavailable"}})
            try:
                await asyncio.sleep(10)
            except asyncio.CancelledError:
                cancelled.set()
                raise
            raise AssertionError("unfinished request was not cancelled")

        with patch("config.OPENAI_API_KEY", "test-key"), patch("config.EMBEDDING_BATCH_SIZE", 1), patch("config.EMBEDDING_CONCURRENCY", 2), \
                patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            with self.assertRaises(NotFoundError):
                await generate_embeddings(["0", "1"])
        self.assertTrue(cancelled.is_set())

    async def test_slow_chunking_does_not_block_health_requests(self):
        started, release = threading.Event(), threading.Event()

        def slow_chunk(*args):
            started.set()
            release.wait(2)
            return ["正文"]

        with patch("services.chunk_service.sliding_window_chunk", side_effect=slow_chunk):
            task = asyncio.create_task(chunk_text("正文"))
            try:
                await asyncio.wait_for(asyncio.to_thread(started.wait), 1)
                self.assertFalse(task.done(), "chunking blocked the event loop")
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as client:
                    response = await asyncio.wait_for(client.get("/api/health"), 0.5)
                self.assertEqual(response.status_code, 200)
            finally:
                release.set()
                await task


class UploadProgressTests(unittest.TestCase):
    def test_progress_can_be_read_while_upload_waits_for_embeddings(self):
        upload_id = str(uuid4())
        reached = threading.Event()
        release = threading.Event()

        async def embed(texts, **options):
            options["on_progress"](1, len(texts))
            reached.set()
            await asyncio.to_thread(release.wait, 3)
            options["on_progress"](len(texts), len(texts))
            return [[0.1] * 1536 for _ in texts]

        with tempfile.TemporaryDirectory() as directory, patch("config.UPLOAD_DIR", directory), patch("api.document.find_upload_versions", return_value=[]), \
                patch("api.document.validate_embedding_provider", new_callable=AsyncMock), \
                patch("api.document.chunk_text", new=AsyncMock(return_value=["正文一", "正文二"])), \
                patch("api.document.generate_embeddings", side_effect=embed), \
                patch("api.document.insert_chunks"), patch("api.document._save_chunk_results"):
            client = TestClient(app)
            results = []
            worker = threading.Thread(target=lambda: results.append(client.post("/api/document/upload", files={"file": ("novel.txt", b"book content")}, data={"upload_id": upload_id})))
            worker.start()
            try:
                self.assertTrue(reached.wait(2))
                duplicate = client.post("/api/document/upload", files={"file": ("novel.txt", b"book content")})
                self.assertEqual(duplicate.status_code, 409)
                progress = client.get(f"/api/document/upload-progress/{upload_id}")
                self.assertEqual(progress.status_code, 200)
                self.assertEqual(progress.json()["stage"], "embedding")
                self.assertEqual((progress.json()["completed"], progress.json()["total"]), (1, 2))
                self.assertEqual(client.get("/api/health").status_code, 200)
            finally:
                release.set()
                worker.join(4)
            self.assertFalse(worker.is_alive())
            self.assertEqual(results[0].status_code, 200, results[0].text)
            self.assertEqual(client.get(f"/api/document/upload-progress/{upload_id}").json()["stage"], "completed")

    def test_failed_preflight_is_reported_without_progress_reaching_completion(self):
        upload_id = str(uuid4())
        from fastapi import HTTPException
        with tempfile.TemporaryDirectory() as directory, patch("config.UPLOAD_DIR", directory), patch("api.document.find_upload_versions", return_value=[]), \
                patch("api.document.validate_embedding_provider", new=AsyncMock(side_effect=HTTPException(502, "接口不可用"))):
            client = TestClient(app)
            response = client.post("/api/document/upload", files={"file": ("novel.txt", b"book content")}, data={"upload_id": upload_id})
        self.assertEqual(response.status_code, 502)
        self.assertEqual(client.get(f"/api/document/upload-progress/{upload_id}").json()["stage"], "error")
        self.assertEqual(client.get(f"/api/document/upload-progress/{uuid4()}").status_code, 404)


if __name__ == "__main__":
    unittest.main()
