from openai import APIError, APIStatusError, APITimeoutError, APIConnectionError


def api_error_status(exc: APIError) -> int:
    if isinstance(exc, APITimeoutError) or isinstance(exc, APIStatusError) and exc.status_code == 504:
        return 504
    return 502


def describe_api_error(exc: APIError) -> str:
    """给页面返回可操作的上游接口错误，不包含请求头或 traceback。"""
    if isinstance(exc, APITimeoutError):
        return "模型接口请求超时，请稍后重试或检查 API 地址。"
    if isinstance(exc, APIConnectionError):
        return "无法连接模型接口，请检查 API 地址和网络。"
    if isinstance(exc, APIStatusError):
        body = exc.body if isinstance(exc.body, dict) else {}
        error = body.get("error", body)
        error = error if isinstance(error, dict) else {}
        message = error.get("message") or exc.message
        if error.get("code") == "model_not_found" or exc.status_code == 404:
            return f"模型不可用：{message}。请在「API 配置」中检查当前密钥分组支持的模型 ID 和 API 地址。"
        if exc.status_code in (401, 403):
            return f"模型接口认证或权限不足：{message}。请检查 API Key 及其可用模型权限。"
        if exc.status_code in (502, 503, 504):
            return f"上游模型服务暂时不可用（HTTP {exc.status_code}），请稍后重试或检查服务商状态。"
        return f"模型接口返回 {exc.status_code}：{message}"
    return "模型接口返回异常响应，请检查接口兼容性。"
