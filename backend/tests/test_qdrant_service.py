"""真实 Qdrant 客户端测试；默认使用本地持久化引擎，也可连接独立服务集合。"""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
import uuid

from fastapi.testclient import TestClient
from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import ResponseHandlingException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from embedding_models import EmbeddingConfig
from main import app
from models.schema import DocumentInfo
from services import qdrant_service as store


class VectorValidationTests(unittest.TestCase):
    def test_invalid_vectors_and_provider_are_rejected_before_connecting(self):
        with patch.object(store, "_connection") as connection:
            for vector, provider in [([1.0], "openai"), ([1.0], "unknown"), ([0.0] * 1024, "bailian"), ([float("nan")] * 1024, "bailian"), ([float("inf")] * 1024, "bailian")]:
                with self.subTest(provider=provider, dimension=len(vector)), self.assertRaises(ValueError):
                    store.search_chunks(vector, provider)
            for top_k in (0, 101):
                with self.assertRaises(ValueError):
                    store.search_chunks([1.0] * 1024, "bailian", top_k)
            connection.assert_not_called()

    def test_query_rejects_invalid_provider_and_top_k(self):
        client = TestClient(app)
        for payload in [{"model_provider": "unknown"}, {"top_k": 0}, {"top_k": 101}]:
            self.assertEqual(client.post("/api/query", json={"question": "test", **payload}).status_code, 422)

    def test_database_outage_is_reported_in_json_and_stream(self):
        client = TestClient(app)
        with patch("api.document.list_stored_documents", side_effect=store.VectorStoreUnavailable("向量库不可用")):
            response = client.get("/api/document/list")
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("traceback", response.json())
        with patch("api.query.generate_embedding", new=AsyncMock(return_value=[1.0])), patch("api.query.has_chunks", return_value=True), patch("api.query.search_chunks", side_effect=store.VectorStoreUnavailable("向量库不可用")):
            response = client.post("/api/query/stream", json={"question": "test"})
        self.assertIn("event: error", response.text)
        self.assertNotIn("event: done", response.text)

    def test_connection_error_does_not_expose_credentials(self):
        store.close_database()
        with patch.object(store, "QdrantClient", side_effect=ValueError("secret-token")):
            with self.assertRaises(store.VectorStoreUnavailable) as error:
                store.initialize_database()
        self.assertNotIn("secret-token", str(error.exception))


class StoreTests:
    def setUp(self):
        store.close_database()
        prefix = f"test_{uuid.uuid4().hex}"
        patcher = patch("config.QDRANT_COLLECTION_PREFIX", prefix)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(store.close_database)
        self.prepare_client()
        store.initialize_database()
        self.addCleanup(self.remove_collections)

    def remove_collections(self):
        client = store.initialize_database()
        for collection in [store.document_collection(), *map(store.chunk_collection, config.EMBEDDING_DIM)]:
            client.delete_collection(collection)

    def document(self, provider="openai", count=2):
        return DocumentInfo(doc_id=str(uuid.uuid4()), filename="测试.txt", chunk_count=count, status="completed", model_provider=provider,
                            embedding_model=config.BAILIAN_EMBEDDING_MODEL if provider == "bailian" else config.OPENAI_EMBEDDING_MODEL,
                            embedding_dim=config.EMBEDDING_DIM[provider])

    def vector(self, provider="openai", coordinate=0, scale=1.0):
        result = [0.0] * config.EMBEDDING_DIM[provider]
        result[coordinate] = scale
        return result

    def test_both_dimensions_scores_order_and_metadata_survive_reconnection(self):
        for provider in config.EMBEDDING_DIM:
            self.assertFalse(store.has_chunks(provider))
            document = self.document(provider)
            vectors = [self.vector(provider), self.vector(provider, 1)]
            store.insert_chunks(document.doc_id, ["相同方向", "正交方向"], vectors, provider, document=document)
            store.close_database()
            self.assertEqual(store.get_document(document.doc_id), document)
            self.assertIn(document, store.list_documents())
            self.assertTrue(store.has_chunks(provider))
            hits = store.search_chunks(vectors[0], provider, top_k=2)
            self.assertEqual([hit["content"] for hit in hits], ["相同方向", "正交方向"])
            self.assertAlmostEqual(hits[0]["score"], 1.0)
            self.assertAlmostEqual(hits[1]["score"], 0.0)
            rows = store.get_doc_chunks(document.doc_id, provider)
            self.assertEqual([row["chunk_index"] for row in rows], [0, 1])
            self.assertEqual([row["vector"] for row in rows], vectors)
            self.assertEqual(uuid.UUID(rows[0]["id"]).version, 5)

    def test_cosine_vectors_are_normalized_and_providers_are_isolated(self):
        document = self.document("bailian", 1)
        store.insert_chunks(document.doc_id, ["百炼内容"], [self.vector("bailian", scale=4.0)], "bailian", document=document)
        self.assertEqual(store.get_doc_chunks(document.doc_id, "bailian")[0]["vector"], self.vector("bailian"))
        self.assertFalse(store.has_chunks("openai"))
        self.assertEqual(store.search_chunks(self.vector()), [])

    def test_context_crosses_chunk_boundary_and_duplicate_uploads_share_one_slot(self):
        chunks = ["某城停电，经过排查，线路绝缘破损。", "线路绝缘破损。工作人员更换了电缆。"]
        for _ in range(2):
            doc = self.document()
            store.insert_chunks(doc.doc_id, chunks, [self.vector(), self.vector(coordinate=1)], document=doc)
        unrelated = self.document(count=1)
        store.insert_chunks(unrelated.doc_id, ["另一城市正在检修。"], [self.vector(coordinate=2)], document=unrelated)
        hits = store.search_chunks(self.vector(), top_k=2, with_context=True)
        self.assertEqual([hit["content"] for hit in hits], ["某城停电，经过排查，线路绝缘破损。工作人员更换了电缆。", "另一城市正在检修。"])
        self.assertAlmostEqual(hits[0]["score"], 1.0)

    def test_same_dimension_models_are_isolated_and_old_documents_remain_accessible(self):
        for provider in ("openai", "bailian"):
            with self.subTest(provider=provider):
                original = config.get_embedding_config(provider)
                old_doc = self.document(provider, 1)
                vector = self.vector(provider)
                store.insert_chunks(old_doc.doc_id, ["原模型资料"], [vector], provider, document=old_doc)
                alternate = EmbeddingConfig(provider, f"custom-{provider}-embedding", original.dimension)
                self.assertNotEqual(store.chunk_collection(provider, original), store.chunk_collection(provider, alternate))
                self.assertFalse(store.has_chunks(provider, embedding_config=alternate))
                new_doc = self.document(provider, 1).model_copy(update={"embedding_model": alternate.model})
                store.insert_chunks(new_doc.doc_id, ["新模型资料"], [vector], provider, document=new_doc)
                store.close_database()
                self.assertEqual([hit["content"] for hit in store.search_chunks(vector, provider, embedding_config=alternate)], ["新模型资料"])
                self.assertEqual([hit["content"] for hit in store.search_chunks(vector, provider)], ["原模型资料"])
                self.assertEqual(store.get_doc_chunks(old_doc.doc_id, provider)[0]["content"], "原模型资料")
                self.assertEqual(store.get_doc_chunks(new_doc.doc_id, provider)[0]["content"], "新模型资料")
                self.assertIn(old_doc, store.list_documents())
                self.assertIn(new_doc, store.list_documents())
                self.assertTrue(store.delete_document(new_doc.doc_id))
                self.assertFalse(store.has_chunks(provider, embedding_config=alternate))
                self.assertTrue(store.has_chunks(provider))

    def test_changed_dimensions_do_not_break_existing_vector_details_or_indexes(self):
        original = self.document(count=1)
        store.insert_chunks(original.doc_id, ["原维度"], [self.vector()], document=original)
        alternate = EmbeddingConfig("openai", "text-embedding-3-small", 64)
        smaller = self.document(count=1).model_copy(update={"embedding_dim": 64})
        store.insert_chunks(smaller.doc_id, ["新维度"], [[1.0] + [0.0] * 63], document=smaller)
        with patch("config.OPENAI_EMBEDDING_MODEL", alternate.model), patch.dict(config.EMBEDDING_DIM, {"openai": 64}):
            self.assertEqual([hit["content"] for hit in store.search_chunks([1.0] + [0.0] * 63)], ["新维度"])
            details = TestClient(app).get(f"/api/document/{original.doc_id}/vectors")
            self.assertEqual(details.status_code, 200, details.text)
            self.assertEqual(details.json()["records"][0]["vector"]["dim"], 1536)
            self.assertEqual(details.json()["schema"]["fields"][-1]["dim"], 1536)
        self.assertEqual([hit["content"] for hit in store.search_chunks(self.vector())], ["原维度"])

    def test_failed_batch_is_unpublished_even_if_cleanup_fails(self):
        client = store.initialize_database()
        document = self.document(count=3)
        original = client.upsert
        calls = 0

        def upsert(*args, **kwargs):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise ResponseHandlingException(OSError("network unavailable"))
            return original(*args, **kwargs)

        with patch("config.QDRANT_BATCH_SIZE", 1), patch.object(client, "upsert", side_effect=upsert), patch.object(client, "delete", side_effect=OSError("cleanup unavailable")):
            with self.assertRaises(store.VectorStoreUnavailable):
                store.insert_chunks(document.doc_id, ["第一块", "第二块", "第三块"], [self.vector()] * 3, document=document)
        self.assertIsNone(store.get_document(document.doc_id))
        self.assertEqual(store.list_documents(), [])
        self.assertEqual(len(store.get_doc_chunks(document.doc_id)), 1)  # 孤立点仍在，但不可召回。
        self.assertFalse(store.has_chunks())
        self.assertEqual(store.search_chunks(self.vector()), [])
        # 同一文档可安全重试，确定性 UUID 不会创建重复分块。
        store.insert_chunks(document.doc_id, ["第一块", "第二块", "第三块"], [self.vector()] * 3, document=document)
        self.assertEqual(len(store.get_doc_chunks(document.doc_id)), 3)

    def test_invalid_chunk_never_writes_and_duplicate_document_is_not_overwritten(self):
        document = self.document()
        with self.assertRaises(ValueError):
            store.insert_chunks(document.doc_id, ["内容", None], [self.vector()] * 2, document=document)
        self.assertIsNone(store.get_document(document.doc_id))
        store.insert_chunks(document.doc_id, ["第一块", "第二块"], [self.vector()] * 2, document=document)
        with self.assertRaises(ValueError):
            store.insert_chunks(document.doc_id, ["不同内容", "第二块"], [self.vector()] * 2, document=document)
        self.assertEqual(store.get_doc_chunks(document.doc_id)[0]["content"], "第一块")

    def test_delete_cleans_chunks_and_handles_arbitrary_legacy_ids(self):
        document = self.document("bailian", 1).model_copy(update={"doc_id": "legacy-doc-' OR true --"})
        store.insert_chunks(document.doc_id, ["内容"], [self.vector("bailian")], "bailian", document=document)
        self.assertFalse(store.delete_document("' OR true --"))
        self.assertTrue(store.delete_document(document.doc_id))
        self.assertIsNone(store.get_document(document.doc_id))
        self.assertEqual(store.get_doc_chunks(document.doc_id, "bailian"), [])
        self.assertFalse(store.has_chunks("bailian"))

    def test_failed_delete_is_hidden_and_can_be_retried(self):
        document = self.document(count=1)
        store.insert_chunks(document.doc_id, ["待删除内容"], [self.vector()], document=document)
        client = store.initialize_database()
        with patch.object(client, "delete", side_effect=OSError("network unavailable")):
            with self.assertRaises(store.VectorStoreUnavailable):
                store.delete_document(document.doc_id)
        self.assertIsNone(store.get_document(document.doc_id))
        self.assertEqual(store.list_documents(), [])
        self.assertFalse(store.has_chunks())
        self.assertEqual(store.search_chunks(self.vector()), [])
        self.assertTrue(store.delete_document(document.doc_id))
        self.assertEqual(store.get_doc_chunks(document.doc_id), [])

    def test_publish_timeout_after_success_keeps_complete_chunks(self):
        document = self.document(count=1)
        client = store.initialize_database()
        original = client.upsert

        def upsert(collection, *args, **kwargs):
            result = original(collection, *args, **kwargs)
            if collection == store.document_collection():
                raise OSError("response lost after publication")
            return result

        with patch.object(client, "upsert", side_effect=upsert):
            with self.assertRaises(store.VectorStoreUnavailable):
                store.insert_chunks(document.doc_id, ["完整内容"], [self.vector()], document=document)
        self.assertEqual(store.get_document(document.doc_id), document)
        self.assertEqual(len(store.get_doc_chunks(document.doc_id)), 1)
        self.assertEqual(store.search_chunks(self.vector())[0]["content"], "完整内容")

    def test_scroll_reads_all_pages_and_orders_chunks(self):
        document = self.document(count=260)
        chunks = [f"分块 {index}" for index in range(260)]
        store.insert_chunks(document.doc_id, chunks, [self.vector()] * len(chunks), document=document)
        self.assertEqual([row["content"] for row in store.get_doc_chunks(document.doc_id)], chunks)
        client = store.initialize_database()
        # 文档列表与可检索文档过滤也必须读取完整分页。
        records = [models.PointStruct(id=str(uuid.uuid4()), vector={}, payload={**self.document().model_dump(), "created_at": str(index)}) for index in range(260)]
        client.upsert(store.document_collection(), records, wait=True)
        self.assertEqual(len(store.list_documents()), 261)

    def test_existing_collection_with_wrong_schema_is_rejected(self):
        client = store.initialize_database()
        with self.assertRaises(store.VectorStoreUnavailable):
            store._ensure_collection(client, store.chunk_collection("openai"), 768)

    def test_v4_uses_fresh_collection_and_excludes_legacy_bailian_documents(self):
        client = store.initialize_database()
        legacy_collection = f"{config.QDRANT_COLLECTION_PREFIX}_chunks_bailian"
        client.create_collection(legacy_collection, vectors_config=models.VectorParams(size=768, distance=models.Distance.COSINE))
        legacy = self.document("bailian", 1).model_dump(exclude={"embedding_model", "embedding_dim"})
        client.upsert(store.document_collection(), [models.PointStruct(id=store._point_id(legacy["doc_id"]), vector={}, payload=legacy)])
        client.upsert(legacy_collection, [models.PointStruct(id=str(uuid.uuid4()), vector=[1.0] + [0.0] * 767, payload={"doc_id": legacy["doc_id"], "chunk_index": 0, "content": "旧 v1 内容"})])
        store.close_database()
        client = store.initialize_database()
        self.assertTrue(client.collection_exists(legacy_collection))
        self.assertEqual(client.get_collection(store.chunk_collection("bailian")).config.params.vectors.size, 1024)
        self.assertEqual(store.list_documents(), [])
        self.assertIsNone(store.get_document(legacy["doc_id"]))
        self.assertFalse(store.has_chunks("bailian"))
        document = self.document("bailian", 1)
        store.insert_chunks(document.doc_id, ["新 v4 内容"], [self.vector("bailian")], "bailian", document=document)
        self.assertEqual([hit["content"] for hit in store.search_chunks(self.vector("bailian"), "bailian")], ["新 v4 内容"])

    def test_bailian_upload_and_vector_details_use_v4(self):
        with tempfile.TemporaryDirectory() as directory, patch("config.UPLOAD_DIR", directory), patch("api.document.CHUNK_RESULTS_DIR", directory), patch("api.document.validate_embedding_provider", new=AsyncMock()), patch("api.document.chunk_text", new=AsyncMock(return_value=["百炼知识库内容"])), patch("api.document.count_tokens", return_value=5), patch("api.document.generate_embeddings", new=AsyncMock(return_value=[self.vector("bailian")])):
            with TestClient(app) as client:
                response = client.post("/api/document/upload", files={"file": ("测试.txt", "内容".encode(), "text/plain")}, data={"model_provider": "bailian"})
                self.assertEqual(response.status_code, 200, response.text)
                doc_id = response.json()["doc_id"]
                details = client.get(f"/api/document/{doc_id}/vectors").json()
                self.assertTrue(details["collection"].endswith("_chunks_bailian_v4"))
                self.assertEqual(details["records"][0]["vector"]["dim"], 1024)
                self.assertEqual(store.get_document(doc_id).embedding_model, "text-embedding-v4")
                self.assertEqual(client.get(f"/api/document/{doc_id}/chunks").json()["config"]["embedding_model"], "text-embedding-v4")

    def test_upload_detail_query_restart_and_delete_through_api(self):
        with tempfile.TemporaryDirectory() as directory, patch("config.UPLOAD_DIR", directory), patch("api.document.CHUNK_RESULTS_DIR", directory), patch("api.document.validate_embedding_provider", new=AsyncMock()), patch("api.document.chunk_text", new=AsyncMock(return_value=["知识库内容"])), patch("api.document.count_tokens", return_value=5), patch("api.document.generate_embeddings", new=AsyncMock(return_value=[self.vector()])), patch("api.query.generate_embedding", new=AsyncMock(return_value=self.vector())), patch("api.query.generate_answer", new=AsyncMock(return_value=("回答", "prompt"))):
            with TestClient(app) as client:
                response = client.post("/api/document/upload", files={"file": ("测试.txt", "知识库内容".encode(), "text/plain")})
                self.assertEqual(response.status_code, 200, response.text)
                doc_id = response.json()["doc_id"]
                details = client.get(f"/api/document/{doc_id}/vectors").json()
                self.assertEqual(details["database"], "Qdrant")
                self.assertEqual(details["collection"], store.chunk_collection("openai"))
                self.assertEqual(details["total_records"], 1)
                self.assertEqual(details["records"][0]["vector"]["dim"], 1536)
                self.assertEqual(client.get(f"/api/document/{doc_id}/chunks").status_code, 200)
                answer = client.post("/api/query", json={"question": "问题", "use_rerank": False})
                self.assertEqual(answer.status_code, 200, answer.text)
                self.assertEqual(answer.json()["contexts"], ["知识库内容"])
            with TestClient(app) as client:
                self.assertIn(doc_id, [row["doc_id"] for row in client.get("/api/document/list").json()])
                self.assertEqual(client.delete(f"/api/document/{doc_id}").status_code, 200)
                self.assertEqual(client.get(f"/api/document/{doc_id}/vectors").status_code, 404)
                self.assertFalse((Path(directory) / f"{doc_id}.txt").exists())
                self.assertFalse((Path(directory) / f"{doc_id}.json").exists())

    def test_same_filename_reuses_legacy_index_and_replaces_only_after_success(self):
        from fastapi import HTTPException

        embed = AsyncMock(return_value=[self.vector()])
        with tempfile.TemporaryDirectory() as directory, patch("config.UPLOAD_DIR", directory), \
                patch("api.document.CHUNK_RESULTS_DIR", directory), patch("api.document.validate_embedding_provider", new=AsyncMock()), \
                patch("api.document.generate_embeddings", new=embed), TestClient(app) as client:
            def upload(content, name="笔记.txt", **settings):
                return client.post("/api/document/upload", files={"file": (name, content.encode())}, data=settings)

            other = upload("相同正文", name="另存.txt").json()["doc_id"]
            # 模拟旧系统留下的两份同名资料；最新一份已有原件和导出，可直接复用。
            legacy = self.document(count=1).model_copy(update={"filename": "笔记.txt"})
            store.insert_chunks(legacy.doc_id, ["相同正文"], [self.vector()], document=legacy)
            latest = self.document(count=1).model_copy(update={"filename": "笔记.txt"})
            store.insert_chunks(latest.doc_id, ["相同正文"], [self.vector()], document=latest)
            for doc in (legacy, latest):
                for suffix in ("txt", "json", "md"):
                    (Path(directory) / f"{doc.doc_id}.{suffix}").write_text("相同正文", encoding="utf-8")
            with patch("api.document.validate_embedding_provider", new=AsyncMock(side_effect=AssertionError("unexpected model call"))):
                same = upload("相同正文").json()
            self.assertEqual((same["action"], same["doc_id"]), ("reused", latest.doc_id))
            self.assertFalse(store.get_doc_chunks(legacy.doc_id))
            self.assertFalse(list(Path(directory).glob(f"{legacy.doc_id}.*")))

            embed.side_effect = HTTPException(502, "接口不可用")
            self.assertEqual(upload("修订正文").status_code, 502)
            self.assertEqual({doc.doc_id for doc in store.list_documents()}, {other, latest.doc_id})
            embed.side_effect = None
            with patch("api.document._save_chunk_results", side_effect=OSError("disk full")):
                with self.assertRaises(OSError):
                    upload("修订正文")
            self.assertIsNotNone(store.get_document(latest.doc_id))

            revised = upload("修订正文").json()
            self.assertEqual(revised["action"], "replaced")
            self.assertFalse(store.get_doc_chunks(latest.doc_id))
            self.assertFalse(list(Path(directory).glob(f"{latest.doc_id}.*")))
            self.assertEqual({hit["content"] for hit in store.search_chunks(self.vector())}, {"相同正文", "修订正文"})
            reconfigured = upload("修订正文", chunk_size="400").json()
            self.assertEqual(reconfigured["action"], "replaced")
            self.assertEqual({doc.doc_id for doc in store.list_documents()}, {other, reconfigured["doc_id"]})
            self.assertEqual(store.get_document(reconfigured["doc_id"]).chunk_size, 400)
            self.assertFalse(store.get_doc_chunks(revised["doc_id"]))


class QdrantLocalTests(StoreTests, unittest.TestCase):
    def remove_collections(self):
        # 本地集合随临时目录清理，先关闭句柄，避免 SDK 删除集合时遗留 SQLite 连接。
        store.close_database()

    def prepare_client(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        patcher = patch.object(store, "QdrantClient", side_effect=lambda **kwargs: QdrantClient(path=directory.name))
        patcher.start()
        self.addCleanup(patcher.stop)
        # 在卸载 factory / 删除临时目录前关闭句柄。
        self.addCleanup(store.close_database)


@unittest.skipUnless(os.getenv("TEST_QDRANT_URL"), "设置 TEST_QDRANT_URL 运行真实 Qdrant 服务测试")
class QdrantServerTests(StoreTests, unittest.TestCase):
    def prepare_client(self):
        for setting, value in [("QDRANT_URL", os.environ["TEST_QDRANT_URL"]), ("QDRANT_API_KEY", os.getenv("TEST_QDRANT_API_KEY", ""))]:
            patcher = patch.object(config, setting, value)
            patcher.start()
            self.addCleanup(patcher.stop)


if __name__ == "__main__":
    unittest.main()
