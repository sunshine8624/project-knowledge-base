"""复制旧 Milvus 集合到 Qdrant；保留原库，重复执行会校验并跳过已迁移文档。"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import config
from models.schema import DocumentInfo
from migrate_pgvector import same_vectors
from services.qdrant_service import close_database, get_document, get_doc_chunks, insert_chunks


def migrate(args):
    # 仅迁移时依赖 pymilvus，应用镜像中无需安装。
    from pymilvus import Collection, connections, utility
    from api import document as document_api

    connections.connect(alias="migration", host=args.milvus_host, port=args.milvus_port)
    migrated = skipped = 0
    try:
        for provider in config.EMBEDDING_DIM:
            name = f"{args.collection_prefix}_{provider}"
            if not utility.has_collection(name, using="migration"):
                print(f"{name}: 集合不存在，跳过")
                continue
            collection = Collection(name, using="migration", consistency_level="Strong")
            collection.load()
            by_document = defaultdict(list)
            iterator = collection.query_iterator(
                batch_size=512, expr="id >= 0", output_fields=["id", "doc_id", "content", "vector"],
            )
            try:
                while batch := iterator.next():
                    for row in batch:
                        by_document[row["doc_id"]].append(row)
            finally:
                iterator.close()

            for doc_id, rows in by_document.items():
                # 应用原先按插入顺序写入；旧自增主键恢复文档中的分块顺序。
                rows.sort(key=lambda row: row["id"])
                chunks = [row["content"] for row in rows]
                vectors = [[float(value) for value in row["vector"]] for row in rows]
                result_path = args.chunk_results / f"{doc_id}.json"
                metadata = json.loads(result_path.read_text()) if result_path.exists() else {}
                settings = metadata.get("config", {})
                if settings.get("model_provider", provider) != provider:
                    raise ValueError(f"{doc_id}: 旧元数据的模型服务商与集合不一致")
                if metadata.get("total_chunks", len(chunks)) != len(chunks):
                    raise ValueError(f"{doc_id}: 旧元数据与 Milvus 分块数量不一致，已停止迁移")
                document = DocumentInfo(
                    doc_id=doc_id,
                    filename=metadata.get("filename", f"{doc_id}（迁移文档）"),
                    chunk_count=len(chunks), status="completed", model_provider=provider,
                    chunk_mode=settings.get("chunk_mode", "sliding"),
                    chunk_size=settings.get("chunk_size", config.DEFAULT_CHUNK_SIZE),
                    overlap=settings.get("overlap", config.DEFAULT_OVERLAP),
                )
                if args.dry_run:
                    print(f"待迁移 {doc_id}: {provider}, {len(chunks)} 个分块")
                    continue
                existing = get_document(doc_id)
                if existing is not None:
                    saved = get_doc_chunks(doc_id, existing.model_provider)
                    if existing != document or [row["content"] for row in saved] != chunks or not same_vectors([row["vector"] for row in saved], vectors):
                        raise ValueError(f"{doc_id}: Qdrant 已有不同内容，已停止迁移；不会覆盖")
                    skipped += 1
                else:
                    insert_chunks(doc_id, chunks, vectors, provider, document=document)
                    migrated += 1
                # 没有旧导出文件时，根据完整分块重建详情，避免迁移后无法打开详情页。
                if not result_path.exists():
                    args.chunk_results.mkdir(parents=True, exist_ok=True)
                    document_api.CHUNK_RESULTS_DIR = str(args.chunk_results)
                    document_api._save_chunk_results(
                        doc_id, document.filename, chunks, vectors,
                        document.chunk_mode, document.chunk_size, document.overlap, provider,
                    )
                print(f"已校验 {doc_id}: {provider}, {len(chunks)} 个分块")
        print(f"完成：新迁移 {migrated} 篇，校验后跳过 {skipped} 篇，dry_run={args.dry_run}")
    finally:
        connections.disconnect("migration")
        close_database()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--milvus-host", default="localhost")
    parser.add_argument("--milvus-port", type=int, default=19530)
    parser.add_argument("--collection-prefix", default="rag_documents")
    parser.add_argument("--chunk-results", type=Path, default=Path(__file__).resolve().parents[1] / "chunk_results")
    parser.add_argument("--dry-run", action="store_true", help="仅读取源数据并显示待迁移文档，不写 Qdrant")
    migrate(parser.parse_args())
