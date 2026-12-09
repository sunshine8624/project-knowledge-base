import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient
from openai import APITimeoutError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from main import app
from services.embedding_service import generate_embedding, generate_embeddings, validate_embedding_provider
from services.llm_service import call_llm


class UploadFailureTests(unittest.TestCase):
    def test_unavailable_embedding_fails_before_chat_analysis(self):
        calls = []

        def handler(request):
            calls.append(request.url.path)
            return httpx.Response(404, json={"error": {"code": "model_not_found", "message": 'Model "text-embedding-3-small" is not available for this group'}})

        with tempfile.TemporaryDirectory() as directory, \
                patch("config.UPLOAD_DIR", directory), patch("api.document.find_upload_versions", return_value=[]), \
                patch("config.OPENAI_API_KEY", "dummy-test-key"), \
                patch("config.OPENAI_BASE_URL", "https://models.example/v1"), \
                patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))), \
                patch("api.document.chunk_text", new_callable=AsyncMock) as chunk_text:
            response = TestClient(app).post("/api/document/upload", files={"file": ("novel.txt", b"book content", "text/plain")}, data={"chunk_mode": "semantic", "chat_model": "selected-chat"})

        self.assertEqual(response.status_code, 502)
        self.assertIn("向量接口检查失败", response.json()["detail"])
        self.assertIn("text-embedding-3-small", response.json()["detail"])
        self.assertEqual(calls, ["/v1/embeddings"])
        chunk_text.assert_not_awaited()

    def test_chat_timeout_reports_stage_and_gateway_timeout(self):
        timeout = APITimeoutError(request=httpx.Request("POST", "https://models.example/v1/chat/completions"))
        with tempfile.TemporaryDirectory() as directory, \
                patch("config.UPLOAD_DIR", directory), patch("api.document.find_upload_versions", return_value=[]), \
                patch("api.document.validate_embedding_provider", new_callable=AsyncMock), \
                patch("api.document.chunk_text", new=AsyncMock(side_effect=timeout)):
            response = TestClient(app).post("/api/document/upload", files={"file": ("novel.txt", b"book content", "text/plain")}, data={"chunk_mode": "semantic"})
        self.assertEqual(response.status_code, 504)
        self.assertIn("文档分块失败", response.json()["detail"])
        self.assertIn("超时", response.json()["detail"])


class RequestDeadlineTests(unittest.IsolatedAsyncioTestCase):
    async def test_chat_total_deadline_stops_slow_request_without_retry(self):
        requests = []

        async def handler(request):
            requests.append(request)
            await asyncio.sleep(1)
            return httpx.Response(200, json={})

        with patch("config.OPENAI_API_KEY", "dummy-test-key"), \
                patch("config.LLM_TIMEOUT_SECONDS", 0.02), \
                patch("services.llm_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            with self.assertRaises(APITimeoutError):
                await call_llm([{"role": "user", "content": "test"}])
        self.assertEqual(len(requests), 1)

    async def test_embedding_total_deadline_stops_slow_preflight(self):
        requests = []

        async def handler(request):
            requests.append(request)
            await asyncio.sleep(1)
            return httpx.Response(200, json={})

        with patch("config.OPENAI_API_KEY", "dummy-test-key"), \
                patch("config.EMBEDDING_TIMEOUT_SECONDS", 0.02), \
                patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            with self.assertRaises(APITimeoutError):
                await validate_embedding_provider()
        self.assertEqual(len(requests), 1)

    async def test_large_embedding_input_is_batched_and_result_order_preserved(self):
        batches = []

        def handler(request):
            batch = json.loads(request.content)["input"]
            batches.append(batch)
            return httpx.Response(200, json={"data": [{"index": i, "embedding": [float(value)]} for i, value in reversed(list(enumerate(batch)))], "model": "test", "object": "list", "usage": {"prompt_tokens": 0, "total_tokens": 0}})

        with patch("config.OPENAI_API_KEY", "dummy-test-key"), \
                patch("config.EMBEDDING_BATCH_SIZE", 2), \
                patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            result = await generate_embeddings(["0", "1", "2", "3", "4"])
        self.assertEqual(batches, [["0", "1"], ["2", "3"], ["4"]])
        self.assertEqual(result, [[0.0], [1.0], [2.0], [3.0], [4.0]])

    async def test_wrong_preflight_dimensions_prevent_database_write(self):
        with patch("services.embedding_service.generate_embedding", new=AsyncMock(return_value=[0.1, 0.2])):
            with self.assertRaises(HTTPException) as error:
                await validate_embedding_provider()
        self.assertIn("1536", error.exception.detail)


class BailianEmbeddingTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.requests = []

    def make_http_client(self):
        def handler(request):
            body = json.loads(request.content)
            self.requests.append((request, body))
            inputs = body["input"] if isinstance(body["input"], list) else [body["input"]]
            return httpx.Response(200, json={"data": [{"index": index, "embedding": [float(text)] + [0.0] * 1023} for index, text in reversed(list(enumerate(inputs)))], "model": body["model"], "object": "list", "usage": {"prompt_tokens": 0, "total_tokens": 0}})
        return httpx.AsyncClient(transport=httpx.MockTransport(handler))

    async def test_query_and_preflight_use_v4_dimensions_and_configured_endpoint(self):
        with patch("config.BAILIAN_API_KEY", "dummy-bailian-key"), \
                patch("config.BAILIAN_BASE_URL", "https://workspace.example/compatible-mode/v1"), \
                patch("services.embedding_service._make_http_client", side_effect=self.make_http_client):
            vector = await generate_embedding("1", "bailian")
        self.assertEqual(len(vector), 1024)
        request, body = self.requests[0]
        self.assertEqual(str(request.url), "https://workspace.example/compatible-mode/v1/embeddings")
        self.assertEqual(request.headers["authorization"], "Bearer dummy-bailian-key")
        self.assertEqual(body["model"], "text-embedding-v4")
        self.assertEqual(body["dimensions"], 1024)

    async def test_document_batches_respect_v4_limit_and_keep_result_order(self):
        with patch("config.BAILIAN_API_KEY", "dummy-bailian-key"), \
                patch("config.EMBEDDING_BATCH_SIZE", 32), \
                patch("services.embedding_service._make_http_client", side_effect=self.make_http_client):
            vectors = await generate_embeddings([str(i) for i in range(23)], "bailian")
        self.assertEqual([len(body["input"]) for _, body in self.requests], [10, 10, 3])
        self.assertEqual([vector[0] for vector in vectors], list(range(23)))
        self.assertTrue(all(len(vector) == 1024 for vector in vectors))
        self.assertTrue(all(body["model"] == "text-embedding-v4" and body["dimensions"] == 1024 for _, body in self.requests))


if __name__ == "__main__":
    unittest.main()
