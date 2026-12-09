"""空知识库短路与服务商隔离：不访问真实数据库或任何上游模型。"""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import ANY, AsyncMock, patch

import httpx
from fastapi.testclient import TestClient
from openai import NotFoundError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from main import app
from services import qdrant_service as store


def stream_events(text):
    events = []
    for block in text.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line)
        if "event" in fields and "data" in fields:
            events.append((fields["event"], json.loads(fields["data"])))
    return events


async def answer_chunks():
    yield "真实"
    yield "回答"


class EmptyKnowledgeQueryTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)

    def test_compound_question_includes_evidence_for_each_subject_within_final_limit(self):
        question = "甲县和乙县分别是怎么恢复供电的？"
        rankings = {
            1: ["甲县停电", "停电公告", "甲县更换电缆", "甲县电缆抢修完成"],
            2: ["甲县停电", "甲县更换电缆", "甲县电缆抢修完成"],
            3: ["乙县修复变压器"],
        }

        def search(vector, **options):
            return [{"content": text, "score": 0.8} for text in rankings[vector[0]]]

        async def rank(messages, **options):
            # 两条甲县证据分数都高于乙县，若把两组混排取前二，就会漏掉乙县。
            lines = messages[0]["content"].splitlines()
            scores = [10 if "电缆" in line else 8 if "变压器" in line else 2 for line in lines if line.startswith("[")]
            return json.dumps({"scores": scores})

        for route in ("/api/query", "/api/query/stream"):
            with self.subTest(route=route), patch("api.query.has_chunks", return_value=True), \
                    patch("api.query.generate_embeddings", new=AsyncMock(return_value=[[1], [2], [3]])) as embed, \
                    patch("api.query.search_chunks", side_effect=search), patch("services.llm_service.call_llm", new=rank), \
                    patch("api.query.generate_answer", new=AsyncMock(return_value=("回答", "prompt"))), \
                    patch("api.query.stream_answer", new=AsyncMock(return_value=(answer_chunks(), "prompt"))):
                response = self.client.post(route, json={"question": question, "top_k": 2})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(embed.await_args.args[0], [question, "甲县是怎么恢复供电的？", "乙县是怎么恢复供电的？"])
                data = stream_events(response.text)[0][1] if route.endswith("/stream") else response.json()
                self.assertCountEqual(data["contexts"], ["乙县修复变压器", "甲县更换电缆"])
                self.assertEqual([hit["content"] for hit in data["retrieval"]], data["contexts"])

    def test_empty_selected_provider_skips_all_model_calls_in_json_and_stream(self):
        for provider in ("openai", "bailian"):
            for route in ("/api/query", "/api/query/stream"):
                with self.subTest(provider=provider, route=route), \
                        patch("api.query.has_chunks", return_value=False) as available, \
                        patch("api.query.generate_embedding", new_callable=AsyncMock) as embed, \
                        patch("api.query.search_chunks") as search, \
                        patch("api.query.rerank_chunks", new_callable=AsyncMock) as rerank, \
                        patch("api.query.generate_answer", new_callable=AsyncMock) as answer, \
                        patch("api.query.stream_answer", new_callable=AsyncMock) as stream:
                    response = self.client.post(route, json={"question": "测试问题", "model_provider": provider, "use_rerank": True})
                    self.assertEqual(response.status_code, 200, response.text)
                    available.assert_called_once_with(model_provider=provider, embedding_config=ANY)
                    embed.assert_not_awaited()
                    search.assert_not_called()
                    rerank.assert_not_awaited()
                    answer.assert_not_awaited()
                    stream.assert_not_awaited()
                    if route.endswith("/stream"):
                        events = stream_events(response.text)
                        self.assertEqual([name for name, _ in events], ["metadata", "delta", "done"])
                        self.assertEqual(events[0][1]["contexts"], [])
                        self.assertEqual(events[0][1]["retrieval"], [])
                        self.assertFalse(events[0][1]["use_rerank"])
                        self.assertEqual(events[0][1]["status"], "empty_knowledge_base")
                        message = events[1][1]["content"]
                    else:
                        data = response.json()
                        self.assertEqual(data["contexts"], [])
                        self.assertEqual(data["retrieval"], [])
                        self.assertFalse(data["use_rerank"])
                        self.assertEqual(data["status"], "empty_knowledge_base")
                        message = data["answer"]
                    self.assertIn("请先上传文档", message)
                    self.assertIn("百炼" if provider == "bailian" else "OpenAI", message)

    def test_nonempty_store_preserves_embedding_retrieval_rerank_and_answer(self):
        for route in ("/api/query", "/api/query/stream"):
            stages = []

            def available(**kwargs):
                stages.append("preflight")
                return True

            async def embedding(*args, **kwargs):
                stages.append("embedding")
                return [0.1]

            def retrieval(*args, **kwargs):
                stages.append("retrieval")
                return [{"content": "已入库内容", "score": 0.8}]

            async def reranking(question, hits, **kwargs):
                stages.append("rerank")
                return [{**hits[0], "rerank_score": 9.0}]

            with self.subTest(route=route), \
                    patch("api.query.has_chunks", side_effect=available), \
                    patch("api.query.generate_embedding", new=AsyncMock(side_effect=embedding)) as embed, \
                    patch("api.query.search_chunks", side_effect=retrieval) as search, \
                    patch("api.query.rerank_chunks", new=AsyncMock(side_effect=reranking)) as rerank, \
                    patch("api.query.generate_answer", new=AsyncMock(return_value=("真实回答", "prompt"))) as answer, \
                    patch("api.query.stream_answer", new=AsyncMock(return_value=(answer_chunks(), "prompt"))) as stream:
                response = self.client.post(route, json={"question": "问题", "model_provider": "bailian", "chat_model": "selected-chat", "top_k": 3, "use_rerank": True})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(stages, ["preflight", "embedding", "retrieval", "rerank"])
                embed.assert_awaited_once_with("问题", model_provider="bailian", embedding_config=ANY)
                search.assert_called_once_with([0.1], model_provider="bailian", top_k=9, embedding_config=embed.await_args.kwargs["embedding_config"], with_context=True)
                rerank.assert_awaited_once()
                if route.endswith("/stream"):
                    stream.assert_awaited_once_with("问题", ["已入库内容"], model_provider="bailian", chat_model="selected-chat")
                    events = stream_events(response.text)
                    self.assertEqual("".join(data["content"] for name, data in events if name == "delta"), "真实回答")
                    self.assertEqual(events[0][1]["retrieval"][0]["rerank_score"], 9.0)
                    self.assertEqual(events[-1][0], "done")
                    answer.assert_not_awaited()
                else:
                    answer.assert_awaited_once_with("问题", ["已入库内容"], model_provider="bailian", chat_model="selected-chat")
                    self.assertEqual(response.json()["answer"], "真实回答")
                    self.assertEqual(response.json()["retrieval"][0]["rerank_score"], 9.0)
                    stream.assert_not_awaited()

    def test_other_provider_data_does_not_make_the_selected_store_nonempty(self):
        for route in ("/api/query", "/api/query/stream"):
            with self.subTest(route=route), \
                    patch("api.query.has_chunks", side_effect=lambda model_provider, **kwargs: model_provider == "bailian") as available, \
                    patch("api.query.generate_embedding", new=AsyncMock(return_value=[0.1])) as embed, \
                    patch("api.query.search_chunks", return_value=[]):
                self.client.post(route, json={"question": "问题", "model_provider": "openai"})
                embed.assert_not_awaited()
                self.client.post(route, json={"question": "问题", "model_provider": "bailian"})
                embed.assert_awaited_once_with("问题", model_provider="bailian", embedding_config=ANY)
                self.assertEqual([call.kwargs["model_provider"] for call in available.call_args_list], ["openai", "bailian"])

    def test_database_failure_is_not_misreported_as_empty_knowledge(self):
        for route in ("/api/query", "/api/query/stream"):
            with self.subTest(route=route), \
                    patch("api.query.has_chunks", side_effect=store.VectorStoreUnavailable("向量库不可用")), \
                    patch("api.query.generate_embedding", new_callable=AsyncMock) as embed:
                response = self.client.post(route, json={"question": "问题"})
                embed.assert_not_awaited()
                self.assertNotIn("请先上传文档", response.text)
                if route.endswith("/stream"):
                    self.assertEqual(stream_events(response.text), [("error", {"detail": "向量库不可用"})])
                else:
                    self.assertEqual(response.status_code, 503)
                    self.assertEqual(response.json()["detail"], "向量库不可用")

    def test_nonempty_store_keeps_real_embedding_model_errors(self):
        error = NotFoundError(
            'Model "text-embedding-3-small" is not available for this group',
            response=httpx.Response(404, request=httpx.Request("POST", "https://models.example/v1/embeddings")),
            body={"error": {"code": "model_not_found"}},
        )
        for route in ("/api/query", "/api/query/stream"):
            with self.subTest(route=route), \
                    patch("api.query.has_chunks", return_value=True), \
                    patch("api.query.generate_embedding", new=AsyncMock(side_effect=error)) as embed, \
                    patch("api.query.search_chunks") as search:
                response = self.client.post(route, json={"question": "问题"})
                embed.assert_awaited_once()
                search.assert_not_called()
                self.assertNotIn("请先上传文档", response.text)
                if route.endswith("/stream"):
                    events = stream_events(response.text)
                    self.assertEqual([name for name, _ in events], ["error"])
                    self.assertIn("text-embedding-3-small", events[0][1]["detail"])
                else:
                    self.assertEqual(response.status_code, 502)
                    self.assertIn("text-embedding-3-small", response.json()["detail"])


class ChunkAvailabilityTests(unittest.TestCase):
    def test_availability_checks_only_the_requested_provider_collection(self):
        for provider in ("openai", "bailian"):
            for present in (False, True):
                with self.subTest(provider=provider, present=present), patch.object(store, "_connection") as get_connection, patch.object(store, "_visible_filter", return_value="visible"), patch.object(store, "_ensure_embedding_collection"):
                    connection = get_connection.return_value.__enter__.return_value
                    connection.scroll.return_value = ([object()] if present else [], None)
                    self.assertIs(store.has_chunks(provider), present)
                    self.assertEqual(connection.scroll.call_args.args[0], f"rag_chunks_{'bailian_v4' if provider == 'bailian' else provider}")
                    self.assertEqual(connection.scroll.call_args.kwargs["scroll_filter"], "visible")

    def test_invalid_provider_is_rejected_before_database_access(self):
        with patch.object(store, "_connection") as get_connection:
            with self.assertRaises(ValueError):
                store.has_chunks("unknown")
            get_connection.assert_not_called()


if __name__ == "__main__":
    unittest.main()
