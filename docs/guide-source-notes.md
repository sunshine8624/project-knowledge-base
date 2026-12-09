# 项目手册素材与学习资料记录

本文件用于仓库维护，不加载到前端文档目录。插图原始路径、作者标识与许可继续保留在 `frontend/public/guide/reference/SOURCES.md` 和同目录 `LICENSE`。页面保留原理图与必要署名，不提供跳转到参考教程的链接；以下记录保留素材与资料的追溯关系。

## architecture.md

*原图来源：[第 2 章 · 3.4 流程分析](https://didilili.github.io/ai-agents-from-zero/#/2-RAG-搭建企业私有%26个人知识库)。Cherry Studio、AnythingLLM 和图中本地模型是参考平台；本系统对应的是 React 页面、FastAPI、Qdrant 与外部模型 API。*

## data-agent.md

*来源：用户提供的 [《电商问数》参考教程](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/0-前言) 执行流程截图。保留原图状态；勾选、灰色节点均为参考项目示例，不能据此判断本项目已完成这些功能。点击图片可放大阅读。*

## deep-research.md

参考教程的 [深度研搜前言](https://didilili.github.io/ai-agents-from-zero/#/实战项目-深度研搜/0-前言) 与 [deepsearch-agents 源码](https://github.com/didilili/deepsearch-agents)，重点学习任务规划、子智能体上下文、文件工作区、异步任务与前端交付。参考项目自身也明确是教学实战样板，不能直接视为具备全部企业治理能力。

全文入口：[DeepAgents 基础与核心概念](https://didilili.github.io/ai-agents-from-zero/#/实战项目-深度研搜/1-DeepAgents基础与核心概念) · [长期记忆与 Backend 存储](https://didilili.github.io/ai-agents-from-zero/#/实战项目-深度研搜/6-长期记忆与Backend存储) · [FastAPI 接口与项目闭环](https://didilili.github.io/ai-agents-from-zero/#/实战项目-深度研搜/14-FastAPI接口与项目闭环)。

## enterprise.md

参考 [电商问数前言](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/0-前言)，重点学习它如何把数据准备、元数据知识库、召回、Agent 和接口交付串起来。

## ingestion.md

*参考插图：[第 19 章 · 文本分割](https://didilili.github.io/ai-agents-from-zero/#/19-RAG检索增强生成)。图解释重叠概念；本项目采用 token 计数，默认值为 500 / 100。*

## langgraph.md

*参考插图：[第 22 章 · LangGraph 概述](https://didilili.github.io/ai-agents-from-zero/#/22-LangGraph概述与快速入门)。图用于解释概念，不表示当前系统已经有这些运行能力。*

实现方法可对照 [shopkeeper-agent 的图定义](https://github.com/didilili/shopkeeper-agent/blob/main/app/agent/graph.py) 和 [对应工作流教程](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/10-问数智能体总览与工作流骨架)。其中 SQL 生成与执行属于电商问数业务，当前知识库不包含这部分能力。

## learning-atlas.md

- [教程目录：03 框架、04 项目、05 微调](https://didilili.github.io/ai-agents-from-zero/#/教程目录大纲)

- [LangChain 总体架构](https://didilili.github.io/ai-agents-from-zero/#/9-LangChain概述与架构) · [LCEL 与链式调用](https://didilili.github.io/ai-agents-from-zero/#/15-LCEL与链式调用)

- [LangGraph 图与状态](https://didilili.github.io/ai-agents-from-zero/#/23-LangGraphAPI：图与状态) · [高级特性](https://didilili.github.io/ai-agents-from-zero/#/25-LangGraph高级特性)

- [MCP](https://didilili.github.io/ai-agents-from-zero/#/20-MCP模型上下文协议) · [多智能体与 A2A](https://didilili.github.io/ai-agents-from-zero/#/26-LangGraph多智能体与A2A) · [Skills](https://didilili.github.io/ai-agents-from-zero/#/27-Skills技能与AI编程工具实践)

- [深度研搜前言](https://didilili.github.io/ai-agents-from-zero/#/实战项目-深度研搜/0-前言) · [微调整体流程](https://didilili.github.io/ai-agents-from-zero/#/28-大模型微调概述与整体流程)

## model-tuning.md

按 [第 28 章：微调概述与整体流程](https://didilili.github.io/ai-agents-from-zero/#/28-大模型微调概述与整体流程) → [第 29 章：数据准备与对话模板](https://didilili.github.io/ai-agents-from-zero/#/29-微调数据准备与对话模板) → [第 30 章：训练原理与高效微调](https://didilili.github.io/ai-agents-from-zero/#/30-模型训练原理与高效微调) → [第 31 章：LLaMA-Factory 实战](https://didilili.github.io/ai-agents-from-zero/#/31-LLaMA-Factory环境搭建与微调实战) → [第 32 章：效果评估与部署](https://didilili.github.io/ai-agents-from-zero/#/32-微调效果评估与模型部署) → [第 33 章：显存优化与多卡训练](https://didilili.github.io/ai-agents-from-zero/#/33-微调显存优化与多卡训练) 跟进。教程训练结果属于其示例，不是本项目成绩。

## overview.md

*原图来源：[《AI 智能体实战速成指南》第 2 章 · RAG 的执行流程](https://didilili.github.io/ai-agents-from-zero/#/2-RAG-搭建企业私有%26个人知识库)。按本项目逐步解读原图，请阅读 [RAG 与知识库图解](/guide/rag-concepts)。*

工程组织和教程写法参考 [shopkeeper-agent](https://github.com/didilili/shopkeeper-agent) 与 [ai-agents-from-zero](https://github.com/didilili/ai-agents-from-zero)。本站选用其中 RAG、知识库流程、Embedding、HNSW 和 LangGraph 等原理插图，每张均标注章节出处，并保留原图内的作者标识。教程仓库采用 [MIT License](/guide/reference/LICENSE)。

## rag-concepts.md

*原图来源：[第 2 章 · 1.3 执行流程](https://didilili.github.io/ai-agents-from-zero/#/2-RAG-搭建企业私有%26个人知识库)。图中保留 LangChain / ChatGLM 与 imClumsyPanda 的原始标注，表示该示意图的技术背景。本项目目前直接使用模型 SDK 与 Qdrant，不依赖这两项技术。*

*原图来源：[第 2 章 · RAG 关键步骤](https://didilili.github.io/ai-agents-from-zero/#/2-RAG-搭建企业私有%26个人知识库)。图中的知识重排序在本项目对应可选 LLM Rerank；本系统当前并非专用重排模型。*

## retrieval.md

*参考插图：[第 18 章 · 向量与 Embedding](https://didilili.github.io/ai-agents-from-zero/#/18-向量数据库与Embedding实战)。此图展示一般原理；当前项目只对提取出的文本生成向量，没有图像 Embedding 能力。*

*参考插图：[第 18 章 · 稠密与稀疏向量](https://didilili.github.io/ai-agents-from-zero/#/18-向量数据库与Embedding实战)。混合检索属于后续规划，当前仅有稠密向量检索。*

## storage.md

*参考插图：[第 18 章 · HNSW 索引](https://didilili.github.io/ai-agents-from-zero/#/18-向量数据库与Embedding实战)。*

## Qdrant 与 Elasticsearch 图解

参考 [电商问数第 5 章：Qdrant 与 ES 快速入门与接入](https://didilili.github.io/ai-agents-from-zero/#/实战项目-电商问数/5-Qdrant与ES快速入门与接入)。应用内 `/guide/storage` 按本仓库 Qdrant 实现重新绘制集合与点、过滤检索、发布协议和双路召回规划图，并补充该章五张原图：数据库类型、GMV 多表达映射、Qdrant Dashboard、Kibana 查询与索引管理。每张图下方说明来源、含义与当前项目边界，MIT 许可及原始路径见 `frontend/public/guide/reference/`。

教程以 MySQL 权威元数据、Qdrant 字段 / 指标向量、ES 字段取值为分工。本项目当前仅实现 Qdrant 文档 RAG；ES、混合召回、业务 SQL 与 LangGraph 均按规划显示。二维余弦实验使用人工设定单位向量并实时计算，不代表模型 Embedding、HNSW 性能或线上评测结果。真实数据预览通过现有文档和向量接口只读获取。

## 2026-12-09 跨模块补充

已核对完整教程目录、33 章主题体系（第 1 章分为三个分章）、电商问数 0–17 章和深度研搜 0–14 章，按本项目模块选用 66 幅原理图。章节映射、取舍与状态边界见 `docs/guide-knowledge-coverage.md`，源版本与逐文件校验值见 `frontend/public/guide/reference/knowledge-manifest.json`。本轮未引用外部产品 UI 或训练结果来表示 KBase 的实现和成绩。
