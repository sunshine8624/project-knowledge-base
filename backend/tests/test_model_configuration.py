"""模型配置和请求选择的回归测试；全部上游请求使用本地 MockTransport。"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from main import app


class ModelConfigurationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self._patch("config.SETTINGS_FILE", str(Path(self.directory.name) / "config" / "settings.json"))
        self._patch("config.UPLOAD_DIR", self.directory.name)
        for key, value in {
            "OPENAI_API_KEY": "test-key-original-123456",
            "OPENAI_BASE_URL": "https://models.example/v1",
            "OPENAI_CHAT_MODEL": "default-chat",
            "BAILIAN_API_KEY": "test-bailian-key-123456",
            "BAILIAN_CHAT_MODEL": "default-bailian",
        }.items():
            self._patch(f"config.{key}", value)
        self.client = TestClient(app, raise_server_exceptions=False)
        self.requests = []
        self.upstream_error = False
        self._patch("services.llm_service._make_http_client", self.make_http_client)

    def _patch(self, *args, **kwargs):
        patcher = patch(*args, **kwargs)
        result = patcher.start()
        self.addCleanup(patcher.stop)
        return result

    def make_http_client(self):
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handle_upstream))

    def handle_upstream(self, request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "chat-a"}, {"id": "chat-b"}], "object": "list"})
        body = json.loads(request.content)
        self.requests.append(body)
        if self.upstream_error:
            return httpx.Response(404, json={"error": {"code": "model_not_found", "message": f"Model {body['model']} is not available for this group"}})
        if body.get("stream"):
            chunks = [
                {"choices": [{"delta": {"content": "回答"}}]},
                {"choices": []},
            ]
            data = "".join(f"data: {json.dumps(chunk)}\n\n" for chunk in chunks) + "data: [DONE]\n\n"
            return httpx.Response(200, text=data, headers={"content-type": "text/event-stream"})
        prompt = body["messages"][-1]["content"]
        content = json.dumps({"chunks": ["文档内容"]}) if "文本：" in prompt else json.dumps({"scores": [9]}) if "scores" in prompt else "回答"
        return httpx.Response(200, json={"id": "test", "object": "chat.completion", "created": 0, "model": body["model"], "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}]})

    def prepare_query(self):
        self._patch("api.query.has_chunks", return_value=True)
        self._patch("api.query.generate_embedding", AsyncMock(return_value=[0.1]))
        self._patch("api.query.search_chunks", return_value=[{"content": "参考内容", "score": 0.8}])

    def test_model_setting_hot_reload_preserves_masked_key_and_unknown_settings(self):
        settings_file = Path(config.SETTINGS_FILE)
        settings_file.parent.mkdir()
        settings_file.write_text(json.dumps({"openai_api_key": config.OPENAI_API_KEY, "openai_base_url": config.OPENAI_BASE_URL, "future_setting": "keep"}))
        public = self.client.get("/api/settings").json()
        self.assertNotEqual(public["openai_api_key"], config.OPENAI_API_KEY)
        response = self.client.post("/api/settings", json={"openai_api_key": public["openai_api_key"], "openai_chat_model": "  chat-a  "})
        self.assertEqual(response.status_code, 200)
        stored = json.loads(settings_file.read_text())
        self.assertEqual(stored["openai_api_key"], "test-key-original-123456")
        self.assertEqual(stored["future_setting"], "keep")
        self.assertEqual(config.OPENAI_CHAT_MODEL, "chat-a")
        self.assertEqual(self.client.get("/api/settings").json()["openai_chat_model"], "chat-a")
        self.assertEqual(settings_file.stat().st_mode & 0o777, 0o600)

    def test_model_environment_fallback_and_settings_precedence(self):
        with patch.dict("os.environ", {"OPENAI_CHAT_MODEL": "env-chat"}):
            config.reload_from_settings()
            self.assertEqual(config.OPENAI_CHAT_MODEL, "env-chat")
            self.client.post("/api/settings", json={"openai_chat_model": "saved-chat"})
            self.assertEqual(config.OPENAI_CHAT_MODEL, "saved-chat")
            self.client.post("/api/settings", json={"openai_chat_model": ""})
            self.assertEqual(config.OPENAI_CHAT_MODEL, "env-chat")

    def test_invalid_settings_do_not_replace_existing_file(self):
        self.client.post("/api/settings", json={"openai_chat_model": "saved-chat"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        response = self.client.post("/api/settings", json={"openai_chat_model": {"bad": True}})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)

    def test_model_list_uses_configured_provider(self):
        response = self.client.get("/api/settings/models?model_provider=openai")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"models": ["chat-a", "chat-b"], "chat_model": "default-chat"})
        self.assertEqual(self.client.get("/api/settings/models?model_provider=invalid").status_code, 422)

    def test_upload_selected_model_is_sent_to_semantic_analysis(self):
        self._patch("api.document.validate_embedding_provider", AsyncMock())
        self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[0.1]]))
        self._patch("api.document.insert_chunks")
        saved = self._patch("api.document._save_chunk_results")
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", "文档内容".encode(), "text/plain")}, data={"chunk_mode": "semantic", "chat_model": "upload-chat"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual([item["model"] for item in self.requests], ["upload-chat"])
        self.assertEqual(saved.call_args.kwargs["chat_model"], "upload-chat")

    def test_sliding_does_not_call_chat_model(self):
        self._patch("api.document.validate_embedding_provider", AsyncMock())
        self._patch("services.chunk_service.sliding_window_chunk", return_value=["文档内容"])
        self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[0.1]]))
        self._patch("api.document.insert_chunks")
        self._patch("api.document._save_chunk_results")
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", b"content", "text/plain")}, data={"chunk_mode": "sliding", "chat_model": "unused-chat"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.requests, [])

    def test_question_selection_controls_rerank_and_answer(self):
        self.prepare_query()
        response = self.client.post("/api/query", json={"question": "问题", "chat_model": "question-chat", "use_rerank": True})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual([item["model"] for item in self.requests], ["question-chat", "question-chat"])

    def test_omitted_model_uses_provider_default(self):
        self.prepare_query()
        response = self.client.post("/api/query", json={"question": "问题", "model_provider": "bailian", "use_rerank": False})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.requests[0]["model"], "default-bailian")

    def test_stream_uses_selected_model_and_completes(self):
        self.prepare_query()
        response = self.client.post("/api/query/stream", json={"question": "问题", "chat_model": "stream-chat", "use_rerank": False})
        self.assertIn("event: delta", response.text)
        self.assertIn("event: done", response.text)
        self.assertEqual(self.requests[0]["model"], "stream-chat")

    def test_unavailable_model_returns_actionable_json_and_stream_error(self):
        self.prepare_query()
        self.upstream_error = True
        payload = {"question": "问题", "chat_model": "missing-chat", "use_rerank": False}
        response = self.client.post("/api/query", json=payload)
        self.assertEqual(response.status_code, 502)
        self.assertIn("missing-chat", response.json()["detail"])
        self.assertIn("模型不可用", response.json()["detail"])
        self.assertNotIn("traceback", response.json())
        stream = self.client.post("/api/query/stream", json=payload)
        self.assertIn("event: error", stream.text)
        self.assertIn("missing-chat", stream.text)
        self.assertNotIn("event: done", stream.text)


if __name__ == "__main__":
    unittest.main()
