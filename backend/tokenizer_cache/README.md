# 离线分词词表

此目录随应用一起打包，供 tiktoken 0.8.0 的 `cl100k_base` 使用。缓存文件名是官方资源 URL 的 SHA-1，内容通过 tiktoken 内置的 SHA-256 校验。

- 来源：https://openaipublic.blob.core.windows.net/encodings/cl100k_base.tiktoken
- 大小：1,681,126 字节
- SHA-256：`223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7`
- tiktoken 项目与 MIT 许可：https://github.com/openai/tiktoken

应用默认将 `TIKTOKEN_CACHE_DIR` 指向此目录；Docker 构建在禁用网络的步骤中验证分词器能够初始化。更新 tiktoken 或分词编码时，需要同步更新词表及离线回归测试。
