"""真实 PDF 解析/渲染与本地 Qdrant；视觉上游用 MockTransport，不消耗 API。"""
import asyncio
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from qdrant_client import QdrantClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from main import app
from services import qdrant_service as store
from services.pdf_vision_service import PdfPage, VisionConfig, describe_page, inspect_pdf, render_page, understand_pdf


def sample_pdf(*, text=True, image=True):
    """图片中的标记没有文本层，用以验证图片信息并非由 extract_text 得到。"""
    buffer = io.BytesIO()
    with Image.new("RGB", (500, 180), "white") as raster:
        ImageDraw.Draw(raster).text((20, 70), "ONLY_IMAGE_STATUS = pending", fill="black")
        raster.save(buffer, "JPEG")
    jpeg = buffer.getvalue()
    operations = b"BT /F1 18 Tf 30 340 Td (Native body) Tj ET\n" if text else b""
    if image:
        operations += b"q 250 0 0 90 30 170 cm /Im1 Do Q\n"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 400] /Resources << /Font << /F1 6 0 R >> /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(operations)).encode() + b" >>\nstream\n" + operations + b"endstream",
        b"<< /Type /XObject /Subtype /Image /Width 500 /Height 180 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + str(len(jpeg)).encode() + b" >>\nstream\n" + jpeg + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(output)
    output.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF".encode())
    return bytes(output)


def completion(model="test-vision", content="ONLY_IMAGE_STATUS：pending", finish_reason="stop"):
    return httpx.Response(200, json={"id": "test", "object": "chat.completion", "created": 0, "model": model,
                                    "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": finish_reason}]})


class PdfParsingTests(unittest.TestCase):
    def test_real_mixed_pdf_keeps_text_and_finds_image_with_rendered_enlargement(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "test.pdf"
            path.write_bytes(sample_pdf())
            pages = inspect_pdf(str(path))
            self.assertEqual(len(pages), 1)
            self.assertIn("Native body", pages[0].text)
            self.assertNotIn("ONLY_IMAGE_STATUS", pages[0].text)
            self.assertTrue(pages[0].visual)
            images = render_page(str(path), pages[0], str(Path(directory) / "pages"))
            self.assertEqual(len(images), 2, "整页与截图放大图都要传给视觉模型")
            self.assertTrue(all(image.startswith("data:image/jpeg;base64,") for image in images))
            with Image.open(Path(directory) / "pages" / "1.jpg") as preview:
                self.assertLessEqual(max(preview.size), 2400)

    def test_scan_without_text_is_visual_but_text_only_and_blank_pages_are_not(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "test.pdf"
            for text, image in [(False, True), (True, False), (False, False)]:
                path.write_bytes(sample_pdf(text=text, image=image))
                pages = inspect_pdf(str(path))
                self.assertEqual(pages[0].visual, image)
                self.assertEqual(bool(pages[0].text), text)

    def test_invalid_pdf_reports_an_actionable_client_error(self):
        with tempfile.NamedTemporaryFile() as source:
            source.write(b"not a PDF")
            source.flush()
            with self.assertRaises(HTTPException) as error:
                inspect_pdf(source.name)
        self.assertEqual(error.exception.status_code, 400)


class VisionRequestTests(unittest.IsolatedAsyncioTestCase):
    async def test_vision_request_uses_image_parts_and_connection_snapshot(self):
        requests = []

        def handler(request):
            requests.append(request)
            return completion()

        settings = VisionConfig("bailian", "test-vision", "snapshot-key", "https://snapshot.example/v1")
        with patch("services.pdf_vision_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            text = await describe_page(["data:image/jpeg;base64,abc"], PdfPage(14, "表格见下", True), settings)
        self.assertIn("ONLY_IMAGE_STATUS", text)
        self.assertEqual(str(requests[0].url), "https://snapshot.example/v1/chat/completions")
        self.assertEqual(requests[0].headers["authorization"], "Bearer snapshot-key")
        body = json.loads(requests[0].content)
        self.assertEqual(body["model"], "test-vision")
        self.assertEqual(body["messages"][-1]["content"][-1]["type"], "image_url")
        self.assertIn("第 14 页", body["messages"][-1]["content"][0]["text"])

    async def test_unsupported_model_and_truncated_or_empty_output_fail_instead_of_losing_images(self):
        settings = VisionConfig("openai", "text-only", "test", "https://test.example/v1")
        responses = [httpx.Response(400, json={"error": {"message": "image_url unsupported"}}),
                     completion(finish_reason="length"), completion(content="")]
        for response in responses:
            with self.subTest(response=response.status_code), patch("services.pdf_vision_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(lambda request: response))):
                with self.assertRaises(HTTPException) as error:
                    await describe_page(["data:image/jpeg;base64,abc"], PdfPage(4, "", True), settings)
                self.assertIn("第 4 页", error.exception.detail)

    async def test_bounded_workers_report_progress_and_keep_page_order(self):
        active = peak = 0
        progress = []
        pages = [PdfPage(number, "", True) for number in range(1, 5)]

        async def describe(images, page, settings):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.02 if page.number == 1 else 0.001)
            active -= 1
            return f"第 {page.number} 页识别结果"

        with patch("config.VISION_CONCURRENCY", 2), patch("services.pdf_vision_service.render_page", return_value=["image"]), \
                patch("services.pdf_vision_service.describe_page", side_effect=describe):
            await understand_pdf("unused", pages, "unused", VisionConfig("openai", "vision", "key", "url"), lambda done, total: progress.append((done, total)))
        self.assertEqual(peak, 2)
        self.assertEqual(progress, [(i, 4) for i in range(5)])
        self.assertEqual([page.description for page in pages], [f"第 {i} 页识别结果" for i in range(1, 5)])

    async def test_failed_page_cancels_pending_requests(self):
        cancelled = asyncio.Event()

        async def describe(images, page, settings):
            if page.number == 1:
                await asyncio.sleep(0.01)
                raise HTTPException(502, "视觉服务不可用")
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                cancelled.set()
                raise

        with patch("config.VISION_CONCURRENCY", 2), patch("services.pdf_vision_service.render_page", return_value=["image"]), \
                patch("services.pdf_vision_service.describe_page", side_effect=describe):
            with self.assertRaises(HTTPException):
                await understand_pdf("unused", [PdfPage(1, "", True), PdfPage(2, "", True)], "unused", VisionConfig("openai", "vision", "key", "url"))
        self.assertTrue(cancelled.is_set())


class PdfUploadTests(unittest.TestCase):
    def setUp(self):
        store.close_database()
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        for target, value in {
            "config.UPLOAD_DIR": str(self.directory / "uploads"),
            "api.document.CHUNK_RESULTS_DIR": str(self.directory / "chunks"),
            "config.MODEL_PROVIDER": "openai", "config.OPENAI_API_KEY": "test-key", "config.OPENAI_VISION_MODEL": "test-vision",
            "config.QDRANT_COLLECTION_PREFIX": "pdf_test",
        }.items():
            self._patch(target, value)
        Path(config.UPLOAD_DIR).mkdir()
        (self.directory / "chunks").mkdir()
        self._patch("services.qdrant_service.QdrantClient", side_effect=lambda **kwargs: QdrantClient(path=str(self.directory / "db")))
        self._patch("api.document.validate_embedding_provider", new_callable=AsyncMock)
        vector = [1.0] + [0.0] * (config.EMBEDDING_DIM["openai"] - 1)

        async def embed(texts, **kwargs):
            return [vector for _ in texts]

        self.embed = self._patch("api.document.generate_embeddings", side_effect=embed)
        self._patch("api.query.generate_embedding", new=AsyncMock(return_value=vector))
        self.requests = []

        def handler(request):
            self.requests.append(json.loads(request.content))
            return completion()

        self._patch("services.pdf_vision_service._make_http_client", side_effect=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
        self.client = TestClient(app)
        self.addCleanup(store.close_database)

    def _patch(self, *args, **kwargs):
        patcher = patch(*args, **kwargs)
        result = patcher.start()
        self.addCleanup(patcher.stop)
        return result

    def upload(self, content=None, **data):
        return self.client.post("/api/document/upload", files={"file": ("prd.pdf", content if content is not None else sample_pdf())}, data=data)

    def test_upload_indexes_image_only_facts_and_query_retrieves_them_with_page_source(self):
        progress_id = str(uuid4())
        response = self.upload(upload_id=progress_id)
        self.assertEqual(response.status_code, 200, response.text)
        doc_id = response.json()["doc_id"]
        details = self.client.get(f"/api/document/{doc_id}/chunks").json()
        self.assertIn("ONLY_IMAGE_STATUS", "\n".join(chunk["content"] for chunk in details["chunks"]))
        self.assertTrue(all("PDF 第 1 页" in chunk["content"] for chunk in details["chunks"]))
        self.assertNotIn("ONLY_IMAGE_STATUS", details["extraction"]["pages"][0]["text"])
        page_url = details["extraction"]["pages"][0]["image_url"]
        self.assertEqual(self.client.get(page_url).headers["content-type"], "image/jpeg")
        with patch("api.query.generate_answer", new=AsyncMock(return_value=("pending", "prompt"))) as answer:
            result = self.client.post("/api/query", json={"question": "ONLY_IMAGE_STATUS 是什么？", "use_rerank": False})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertIn("ONLY_IMAGE_STATUS", "\n".join(answer.await_args.args[1]))
        self.assertEqual(self.client.get(f"/api/document/upload-progress/{progress_id}").json()["stage"], "completed")
        self.assertEqual(self.client.delete(f"/api/document/{doc_id}").status_code, 200)
        self.assertFalse((Path(config.UPLOAD_DIR) / f"{doc_id}.pages").exists())
        self.assertEqual(self.client.get(page_url).status_code, 404)

    def test_scan_can_be_imported_without_native_text_and_pure_text_needs_no_vision_key(self):
        scanned = self.upload(sample_pdf(text=False))
        self.assertEqual(scanned.status_code, 200, scanned.text)
        count = len(self.requests)
        with patch("config.OPENAI_API_KEY", ""):
            plain = self.upload(sample_pdf(image=False))
        self.assertEqual(plain.status_code, 200, plain.text)
        self.assertEqual(len(self.requests), count)

    def test_old_pdf_is_reprocessed_but_unchanged_new_pdf_is_reused_and_model_change_reprocesses(self):
        first = self.upload().json()
        self.assertEqual(first["action"], "created")
        self.assertEqual(self.upload().json()["action"], "reused")
        count = len(self.requests)
        # 模拟旧版仅提取文本的 PDF 索引。
        client = store.initialize_database()
        client.set_payload(store.document_collection(), {"extraction_version": None}, [store._point_id(first["doc_id"])])
        second = self.upload().json()
        self.assertEqual(second["action"], "replaced")
        self.assertEqual(len(self.requests), count + 1)
        with patch("config.OPENAI_VISION_MODEL", "another-vision"):
            third = self.upload().json()
        self.assertEqual(third["action"], "replaced")
        self.assertEqual(self.requests[-1]["model"], "another-vision")

    def test_vision_failure_preserves_previous_index_and_cleans_new_page_files(self):
        first = self.upload().json()
        before = {file.name for file in Path(config.UPLOAD_DIR).iterdir()}
        with patch("services.pdf_vision_service.describe_page", new=AsyncMock(side_effect=HTTPException(502, "视觉失败"))):
            response = self.upload(sample_pdf(text=False))
        self.assertEqual(response.status_code, 502, response.text)
        self.assertEqual([doc.doc_id for doc in store.list_documents()], [first["doc_id"]])
        self.assertEqual({file.name for file in Path(config.UPLOAD_DIR).iterdir()}, before)

    def test_pdf_semantic_inputs_are_batched_without_dropping_visual_transcript_tail(self):
        async def chunks(text, **kwargs):
            self.assertLessEqual(len(text), 7500)
            return [text]

        with patch("services.pdf_vision_service.describe_page", new=AsyncMock(return_value="识别内容" * 5000 + "TRANSCRIPT_END")), \
                patch("api.document.chunk_text", side_effect=chunks):
            response = self.upload(chunk_mode="semantic")
        self.assertEqual(response.status_code, 200, response.text)
        details = self.client.get(f"/api/document/{response.json()['doc_id']}/chunks").json()
        self.assertIn("TRANSCRIPT_END", details["chunks"][-1]["content"])


if __name__ == "__main__":
    unittest.main()
