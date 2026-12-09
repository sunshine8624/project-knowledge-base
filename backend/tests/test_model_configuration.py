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
        self._patch("api.document.find_upload_versions", return_value=[])
        for key, value in {
            "MODEL_PROVIDER": "openai",
            "OPENAI_API_KEY": "test-key-original-123456",
            "OPENAI_BASE_URL": "https://models.example/v1",
            "OPENAI_CHAT_MODEL": "default-chat",
            "OPENAI_VISION_MODEL": "default-vision",
            "BAILIAN_API_KEY": "test-bailian-key-123456",
            "BAILIAN_BASE_URL": "https://bailian.example/compatible-mode/v1",
            "BAILIAN_CHAT_MODEL": "default-bailian",
            "BAILIAN_VISION_MODEL": "default-bailian-vision",
            "OPENAI_EMBEDDING_MODEL": "text-embedding-3-small",
            "BAILIAN_EMBEDDING_MODEL": "text-embedding-v4",
            "EMBEDDING_DIM": {"openai": 1536, "bailian": 1024},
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

    def test_vision_model_is_saved_and_hot_reloaded_independently_from_chat(self):
        response = self.client.post("/api/settings", json={"openai_chat_model": "text-chat", "openai_vision_model": "  vendor-vision  ", "bailian_vision_model": "qwen-vl-max"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(config.get_chat_model("openai"), "text-chat")
        settings = config.get_vision_config("openai")
        self.assertEqual(settings.model, "vendor-vision")
        self.assertEqual(settings.api_key, config.OPENAI_API_KEY)
        self.assertEqual(settings.base_url, config.OPENAI_BASE_URL)
        self.assertEqual(self.client.get("/api/settings").json()["bailian_vision_model"], "qwen-vl-max")
        for invalid in (None, 1, {}, "x" * 201):
            with self.subTest(invalid=type(invalid).__name__):
                self.assertEqual(self.client.post("/api/settings", json={"openai_vision_model": invalid}).status_code, 422)
        self.assertEqual(config.get_vision_config("openai").model, "vendor-vision")

    def test_vision_model_environment_fallback(self):
        with patch.dict("os.environ", {"BAILIAN_VISION_MODEL": "env-vision"}):
            self.assertEqual(self.client.post("/api/settings", json={"bailian_vision_model": ""}).status_code, 200)
            self.assertEqual(config.get_vision_config("bailian").model, "env-vision")

    def test_default_provider_is_unique_persisted_and_hot_reloaded(self):
        for provider in ("bailian", "openai"):
            with self.subTest(provider=provider):
                response = self.client.post("/api/settings", json={"default_model_provider": provider})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(config.MODEL_PROVIDER, provider)
                self.assertEqual(self.client.get("/api/settings").json()["default_model_provider"], provider)
                self.assertEqual(json.loads(Path(config.SETTINGS_FILE).read_text())["default_model_provider"], provider)

    def test_invalid_default_provider_does_not_replace_saved_configuration(self):
        self.client.post("/api/settings", json={"default_model_provider": "bailian"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        for value in ("", "unknown", ["openai", "bailian"], None):
            with self.subTest(value=value):
                response = self.client.post("/api/settings", json={"default_model_provider": value})
                self.assertEqual(response.status_code, 422)
                self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)
                self.assertEqual(config.MODEL_PROVIDER, "bailian")

    def test_default_provider_uses_environment_until_a_saved_choice_exists(self):
        with patch.dict("os.environ", {"MODEL_PROVIDER": "bailian"}):
            config.reload_from_settings()
            self.assertEqual(config.MODEL_PROVIDER, "bailian")
            response = self.client.post("/api/settings", json={"default_model_provider": "openai"})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(config.MODEL_PROVIDER, "openai")

    def test_invalid_settings_do_not_replace_existing_file(self):
        self.client.post("/api/settings", json={"openai_chat_model": "saved-chat"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        response = self.client.post("/api/settings", json={"openai_chat_model": {"bad": True}})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)

    def test_bailian_base_url_is_saved_reloaded_and_used_for_model_requests(self):
        base_url = "https://workspace.example/compatible-mode/v1"
        response = self.client.post("/api/settings", json={"bailian_base_url": f"  {base_url}  ", "bailian_api_key": "dummy-bailian-key"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(config.BAILIAN_BASE_URL, base_url)
        self.assertEqual(self.client.get("/api/settings").json()["bailian_base_url"], base_url)
        urls = []

        def handler(request):
            urls.append(str(request.url))
            return self.handle_upstream(request)

        with patch("services.llm_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = self.client.get("/api/settings/models?model_provider=bailian")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(urls, [f"{base_url}/models"])

    def test_bailian_base_url_uses_environment_then_saved_settings(self):
        with patch.dict("os.environ", {"BAILIAN_BASE_URL": "https://environment.example/v1"}):
            config.reload_from_settings()
            self.assertEqual(config.BAILIAN_BASE_URL, "https://environment.example/v1")
            self.client.post("/api/settings", json={"bailian_base_url": "https://saved.example/v1"})
            self.assertEqual(config.BAILIAN_BASE_URL, "https://saved.example/v1")
            self.client.post("/api/settings", json={"bailian_base_url": ""})
            self.assertEqual(config.BAILIAN_BASE_URL, "https://environment.example/v1")
        with patch.dict("os.environ", {"BAILIAN_BASE_URL": ""}):
            config.reload_from_settings()
            self.assertEqual(config.BAILIAN_BASE_URL, config.BAILIAN_DEFAULT_BASE_URL)

    def test_model_list_uses_configured_provider(self):
        response = self.client.get("/api/settings/models?model_provider=openai")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"models": ["chat-a", "chat-b"], "chat_model": "default-chat"})
        self.assertEqual(self.client.get("/api/settings/models?model_provider=invalid").status_code, 422)

    def embedding_change(self, model="text-embedding-3-large", dimension=3072):
        return {"openai_embedding_model": model, "openai_embedding_dimension": dimension,
                "embedding_change_confirmation": {"openai": {"model": config.OPENAI_EMBEDDING_MODEL, "dimension": config.EMBEDDING_DIM["openai"]}}}

    def test_embedding_catalog_includes_multiple_models_and_dimensions(self):
        for provider in ("openai", "bailian"):
            result = self.client.get(f"/api/settings/embedding-models?model_provider={provider}")
            self.assertEqual(result.status_code, 200)
            self.assertGreater(len(result.json()["models"]), 1)
            self.assertTrue(all(item["dimension"] > 0 for item in result.json()["models"]))

    def test_embedding_change_requires_confirmation_against_current_configuration(self):
        self.client.post("/api/settings", json={"openai_chat_model": "keep-chat"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        for confirmation in (None, True, {"openai": {"model": "outdated-model", "dimension": 1536}}):
            with self.subTest(confirmation=confirmation), patch("api.settings.validate_embedding_provider", new_callable=AsyncMock) as validate:
                body = self.embedding_change()
                body["embedding_change_confirmation"] = confirmation
                response = self.client.post("/api/settings", json=body)
                self.assertEqual(response.status_code, 409)
                validate.assert_not_awaited()
                self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)

    def test_embedding_change_validates_new_model_before_persisting_and_hot_reloads(self):
        requests = []

        def handler(request):
            body = json.loads(request.content)
            requests.append(body)
            return httpx.Response(200, json={"object": "list", "data": [{"index": 0, "embedding": [1.0] * body["dimensions"]}], "model": body["model"], "usage": {"prompt_tokens": 1, "total_tokens": 1}})

        body = {**self.embedding_change(), "openai_api_key": "new-embedding-key", "openai_base_url": "https://embedding.example/v1"}
        with patch("services.embedding_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = self.client.post("/api/settings", json=body)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(requests[0]["model"], "text-embedding-3-large")
        self.assertEqual(requests[0]["dimensions"], 3072)
        self.assertEqual(config.OPENAI_EMBEDDING_MODEL, "text-embedding-3-large")
        self.assertEqual(config.EMBEDDING_DIM["openai"], 3072)
        public = self.client.get("/api/settings").json()
        self.assertEqual(public["openai_embedding_dimension"], 3072)
        self.assertNotEqual(public["openai_api_key"], "new-embedding-key")
        stored = json.loads(Path(config.SETTINGS_FILE).read_text())
        self.assertNotIn("embedding_change_confirmation", stored)

    def test_embedding_verification_failure_leaves_all_settings_unchanged(self):
        self.client.post("/api/settings", json={"openai_chat_model": "keep-chat", "openai_api_key": "keep-key"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        with patch("services.embedding_service.generate_embedding", new=AsyncMock(return_value=[0.1, 0.2])):
            response = self.client.post("/api/settings", json={**self.embedding_change(), "openai_chat_model": "must-not-save"})
        self.assertEqual(response.status_code, 502, response.text)
        self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)
        self.assertEqual(config.OPENAI_CHAT_MODEL, "keep-chat")
        self.assertEqual(config.OPENAI_EMBEDDING_MODEL, "text-embedding-3-small")

    def test_invalid_embedding_dimensions_and_unconfirmed_custom_model_are_rejected(self):
        for dimension in (0, -1, 65537, True, 1.5, "1536"):
            with self.subTest(dimension=dimension):
                self.assertEqual(self.client.post("/api/settings", json={"openai_embedding_dimension": dimension}).status_code, 422)
        self.assertEqual(self.client.post("/api/settings", json={"openai_embedding_model": "custom-embedding"}).status_code, 409)
        self.assertEqual(self.client.post("/api/settings", json={"openai_embedding_dimension": 64}).status_code, 422)
        self.assertEqual(self.client.post("/api/settings", json=self.embedding_change(dimension=64)).status_code, 422)

    def test_custom_embedding_and_dimension_are_saved_after_confirmation(self):
        with patch("api.settings.generate_embedding", new=AsyncMock(return_value=[0.1] * 768)) as generate:
            body = self.embedding_change("vendor/embedding-custom")
            body.pop("openai_embedding_dimension")
            response = self.client.post("/api/settings", json=body)
        self.assertEqual(response.status_code, 200, response.text)
        profile = generate.await_args.kwargs["embedding_config"]
        self.assertEqual(profile.model, "vendor/embedding-custom")
        self.assertEqual(config.get_embedding_config().dimension, 768)

    def test_clearing_endpoint_validates_the_default_endpoint_that_will_be_saved(self):
        with patch.dict("os.environ", {"OPENAI_BASE_URL": ""}), patch("api.settings.validate_embedding_provider", new_callable=AsyncMock) as validate:
            response = self.client.post("/api/settings", json={**self.embedding_change(), "openai_base_url": ""})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(validate.await_args.kwargs["embedding_config"].base_url, "https://api.openai.com/v1")
        self.assertEqual(config.OPENAI_BASE_URL, "https://api.openai.com/v1")

    def test_custom_model_invalid_vector_does_not_replace_the_existing_configuration(self):
        self.client.post("/api/settings", json={"openai_api_key": "keep-key"})
        before = Path(config.SETTINGS_FILE).read_bytes()
        with patch("api.settings.generate_embedding", new=AsyncMock(return_value=[0.0] * 64)):
            body = self.embedding_change("vendor/custom")
            body.pop("openai_embedding_dimension")
            response = self.client.post("/api/settings", json=body)
        self.assertEqual(response.status_code, 502, response.text)
        self.assertEqual(Path(config.SETTINGS_FILE).read_bytes(), before)

    def test_upload_selected_model_is_sent_to_semantic_analysis(self):
        self._patch("api.document.validate_embedding_provider", AsyncMock())
        self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[0.1]]))
        self._patch("api.document.insert_chunks")
        saved = self._patch("api.document._save_chunk_results")
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", "文档内容".encode(), "text/plain")}, data={"chunk_mode": "semantic", "chat_model": "upload-chat"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual([item["model"] for item in self.requests], ["upload-chat"])
        self.assertEqual(saved.call_args.kwargs["chat_model"], "upload-chat")

    def test_upload_without_model_selection_uses_saved_default_provider_and_models(self):
        result = self.client.post("/api/settings", json={
            "default_model_provider": "bailian", "bailian_chat_model": "document-default-chat",
            "bailian_api_key": "dummy-bailian-key", "bailian_base_url": "https://bailian.example/v1",
        })
        self.assertEqual(result.status_code, 200, result.text)
        validate = self._patch("api.document.validate_embedding_provider", AsyncMock())
        embed = self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[0.1] * 1024]))
        insert = self._patch("api.document.insert_chunks")
        saved = self._patch("api.document._save_chunk_results")
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", "文档内容".encode(), "text/plain")}, data={"chunk_mode": "semantic"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["model_provider"], "bailian")
        self.assertEqual([item["model"] for item in self.requests], ["document-default-chat"])
        self.assertEqual(validate.await_args.args[0], "bailian")
        self.assertEqual(embed.await_args.kwargs["embedding_config"].provider, "bailian")
        self.assertEqual(insert.call_args.kwargs["document"].model_provider, "bailian")
        self.assertEqual(saved.call_args.kwargs["chat_model"], "document-default-chat")

    def test_answer_model_provider_does_not_change_default_embedding_provider(self):
        async def tokens():
            yield "回答"

        for route in ("/api/query", "/api/query/stream"):
            with self.subTest(route=route), patch("config.MODEL_PROVIDER", "bailian"), \
                    patch("api.query.has_chunks", return_value=True) as available, \
                    patch("api.query.generate_embedding", new=AsyncMock(return_value=[0.1])) as embed, \
                    patch("api.query.search_chunks", return_value=[{"content": "参考内容", "score": 0.8}]) as search, \
                    patch("api.query.rerank_chunks", new=AsyncMock(return_value=[{"content": "参考内容", "score": 0.8}])) as rerank, \
                    patch("api.query.generate_answer", new=AsyncMock(return_value=("回答", "prompt"))) as answer, \
                    patch("api.query.stream_answer", new=AsyncMock(return_value=(tokens(), "prompt"))) as stream:
                response = self.client.post(route, json={"question": "问题", "chat_model_provider": "openai", "chat_model": "any-answer-model"})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(available.call_args.kwargs["model_provider"], "bailian")
                self.assertEqual(embed.await_args.kwargs["model_provider"], "bailian")
                self.assertEqual(search.call_args.kwargs["model_provider"], "bailian")
                self.assertEqual(rerank.await_args.kwargs["model_provider"], "openai")
                selected = stream if route.endswith("/stream") else answer
                self.assertEqual(selected.await_args.kwargs["model_provider"], "openai")
                self.assertEqual(selected.await_args.kwargs["chat_model"], "any-answer-model")

    def test_omitted_query_provider_resolves_latest_default_for_each_request(self):
        for provider in ("bailian", "openai"):
            with self.subTest(provider=provider), patch("config.MODEL_PROVIDER", provider), \
                    patch("api.query.has_chunks", return_value=False) as available:
                response = self.client.post("/api/query", json={"question": "问题"})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(available.call_args.kwargs["model_provider"], provider)

    def test_sliding_does_not_call_chat_model(self):
        self._patch("api.document.validate_embedding_provider", AsyncMock())
        self._patch("services.chunk_service.sliding_window_chunk", return_value=["文档内容"])
        self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[0.1]]))
        self._patch("api.document.insert_chunks")
        self._patch("api.document._save_chunk_results")
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", b"content", "text/plain")}, data={"chunk_mode": "sliding", "chat_model": "unused-chat"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.requests, [])

    def test_upload_keeps_embedding_snapshot_when_settings_change_during_chunking(self):
        original = config.get_embedding_config("openai")
        validate = self._patch("api.document.validate_embedding_provider", AsyncMock())
        generate = self._patch("api.document.generate_embeddings", AsyncMock(return_value=[[1.0] * 1536]))
        insert = self._patch("api.document.insert_chunks")
        saved = self._patch("api.document._save_chunk_results")

        async def chunk(*args, **kwargs):
            config.OPENAI_EMBEDDING_MODEL = "different-embedding"
            config.EMBEDDING_DIM = {"openai": 768, "bailian": 1024}
            return ["处理中切换了配置"]

        self._patch("api.document.chunk_text", AsyncMock(side_effect=chunk))
        response = self.client.post("/api/document/upload", files={"file": ("sample.txt", b"content", "text/plain")})
        self.assertEqual(response.status_code, 200, response.text)
        snapshot = validate.await_args.kwargs["embedding_config"]
        self.assertEqual(snapshot, original)
        self.assertIs(generate.await_args.kwargs["embedding_config"], snapshot)
        self.assertEqual(insert.call_args.kwargs["document"].embedding_model, original.model)
        self.assertEqual(insert.call_args.kwargs["document"].embedding_dim, original.dimension)
        self.assertIs(saved.call_args.kwargs["embedding_config"], snapshot)

    def test_query_keeps_embedding_snapshot_across_availability_embedding_and_search(self):
        original = config.get_embedding_config("openai")

        def available(**kwargs):
            config.OPENAI_EMBEDDING_MODEL = "different-embedding"
            config.EMBEDDING_DIM = {"openai": 768, "bailian": 1024}
            return True

        self._patch("api.query.has_chunks", side_effect=available)
        generate = self._patch("api.query.generate_embedding", AsyncMock(return_value=[1.0]))
        search = self._patch("api.query.search_chunks", return_value=[])
        response = self.client.post("/api/query", json={"question": "问题"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(generate.await_args.kwargs["embedding_config"], original)
        self.assertIs(generate.await_args.kwargs["embedding_config"], search.call_args.kwargs["embedding_config"])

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
