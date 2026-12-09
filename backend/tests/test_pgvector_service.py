"""纯校验测试，以及显式设置 TEST_DATABASE_URL 后运行的真实 pgvector 集成测试。"""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
import uuid

from fastapi.testclient import TestClient
from psycopg import sql

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from main import app
from models.schema import DocumentInfo
from services import pgvector_service as store


class VectorValidationTests(unittest.TestCase):
    def test_invalid_vectors_and_provider_are_rejected_before_connecting(self):
        with patch.object(store, "_connection") as connection:
            for vector, provider in [([1.0], "openai"), ([1.0], "unknown"), ([0.0] * 768, "bailian"), ([float("nan")] * 768, "bailian")]:
                with self.subTest(provider=provider, dimension=len(vector)):
                    with self.assertRaises(ValueError):
                        store.search_chunks(vector, provider)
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
        with patch("api.query.generate_embedding", new=AsyncMock(return_value=[1.0])), \
                patch("api.query.has_chunks", return_value=True), \
                patch("api.query.search_chunks", side_effect=store.VectorStoreUnavailable("向量库不可用")):
            response = client.post("/api/query/stream", json={"question": "test"})
        self.assertIn("event: error", response.text)
        self.assertNotIn("event: done", response.text)


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "设置 TEST_DATABASE_URL 运行真实 PostgreSQL 集成测试")
class PgvectorIntegrationTests(unittest.TestCase):
    def setUp(self):
        store.close_database()
        patcher = patch("config.DATABASE_URL", os.environ["TEST_DATABASE_URL"])
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(store.close_database)
        store.initialize_database()
        self.doc_ids = []
        self.addCleanup(self.remove_documents)

    def remove_documents(self):
        for doc_id in self.doc_ids:
            store.delete_document(doc_id)

    def document(self, provider="openai", count=2):
        doc_id = str(uuid.uuid4())
        self.doc_ids.append(doc_id)
        return DocumentInfo(doc_id=doc_id, filename="测试.txt", chunk_count=count, status="completed", model_provider=provider)

    def vector(self, provider="openai", coordinate=0):
        result = [0.0] * config.EMBEDDING_DIM[provider]
        result[coordinate] = 1.0
        return result

    def test_both_dimensions_scores_order_and_metadata_survive_reconnection(self):
        for provider in config.EMBEDDING_DIM:
            document = self.document(provider)
            vectors = [self.vector(provider), self.vector(provider, 1)]
            store.insert_chunks(document.doc_id, ["相同方向", "正交方向"], vectors, provider, document=document)
            store.close_database()
            self.assertEqual(store.get_document(document.doc_id), document)
            self.assertIn(document, store.list_documents())
            hits = store.search_chunks(vectors[0], provider, top_k=2)
            self.assertEqual([hit["content"] for hit in hits], ["相同方向", "正交方向"])
            self.assertAlmostEqual(hits[0]["score"], 1.0)
            self.assertAlmostEqual(hits[1]["score"], 0.0)
            rows = store.get_doc_chunks(document.doc_id, provider)
            self.assertEqual([row["chunk_index"] for row in rows], [0, 1])
            self.assertEqual([row["vector"] for row in rows], vectors)

    def test_failed_chunk_write_rolls_back_document_and_all_chunks(self):
        document = self.document()
        with self.assertRaises(store.VectorStoreUnavailable):
            store.insert_chunks(document.doc_id, ["有效分块", None], [self.vector(), self.vector()], document=document)
        self.assertIsNone(store.get_document(document.doc_id))
        self.assertEqual(store.get_doc_chunks(document.doc_id), [])

    def test_delete_cascades_and_doc_id_is_parameterized(self):
        document = self.document("bailian", 1)
        store.insert_chunks(document.doc_id, ["内容"], [self.vector("bailian")], "bailian", document=document)
        self.assertFalse(store.delete_document("' OR true --"))
        self.assertEqual(store.get_doc_chunks("' OR true --", "bailian"), [])
        self.assertTrue(store.delete_document(document.doc_id))
        self.assertIsNone(store.get_document(document.doc_id))
        self.assertEqual(store.get_doc_chunks(document.doc_id, "bailian"), [])

    def test_cosine_query_can_use_hnsw_index(self):
        from pgvector.psycopg import Vector
        with store._connection() as connection:
            connection.execute("SET LOCAL enable_seqscan = off")
            plan = connection.execute(sql.SQL("EXPLAIN SELECT content FROM {} ORDER BY vector <=> %s LIMIT 5").format(sql.Identifier(store.chunk_table("openai"))), (Vector(self.vector()),)).fetchall()
        self.assertIn("rag_chunks_openai_vector_hnsw", str(plan))

    def test_upload_detail_query_restart_and_delete_through_api(self):
        with tempfile.TemporaryDirectory() as directory, \
                patch("config.UPLOAD_DIR", directory), \
                patch("api.document.CHUNK_RESULTS_DIR", directory), \
                patch("api.document.validate_embedding_provider", new=AsyncMock()), \
                patch("api.document.chunk_text", new=AsyncMock(return_value=["知识库内容"])), \
                patch("api.document.count_tokens", return_value=5), \
                patch("api.document.generate_embeddings", new=AsyncMock(return_value=[self.vector()])), \
                patch("api.query.generate_embedding", new=AsyncMock(return_value=self.vector())), \
                patch("api.query.generate_answer", new=AsyncMock(return_value=("回答", "prompt"))):
            with TestClient(app) as client:
                response = client.post("/api/document/upload", files={"file": ("测试.txt", "知识库内容".encode(), "text/plain")})
                self.assertEqual(response.status_code, 200, response.text)
                doc_id = response.json()["doc_id"]
                self.doc_ids.append(doc_id)
                details = client.get(f"/api/document/{doc_id}/vectors").json()
                self.assertEqual(details["database"], "PostgreSQL + pgvector")
                self.assertEqual(details["total_records"], 1)
                self.assertEqual(details["records"][0]["vector"]["dim"], 1536)
                self.assertEqual(client.get(f"/api/document/{doc_id}/chunks").status_code, 200)
                answer = client.post("/api/query", json={"question": "问题", "use_rerank": False})
                self.assertEqual(answer.status_code, 200, answer.text)
                self.assertEqual(answer.json()["contexts"], ["知识库内容"])
            # 新生命周期重新打开连接池，文档列表仍然存在。
            with TestClient(app) as client:
                self.assertIn(doc_id, [row["doc_id"] for row in client.get("/api/document/list").json()])
                self.assertEqual(client.delete(f"/api/document/{doc_id}").status_code, 200)
                self.assertEqual(client.get(f"/api/document/{doc_id}/vectors").status_code, 404)
                self.assertFalse((Path(directory) / f"{doc_id}.txt").exists())
                self.assertFalse((Path(directory) / f"{doc_id}.json").exists())


if __name__ == "__main__":
    unittest.main()
