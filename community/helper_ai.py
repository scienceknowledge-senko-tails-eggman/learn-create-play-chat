"""Generate replies without passing room history or storing provider credentials."""
from contextlib import contextmanager
from contextvars import ContextVar
from http.client import HTTPException
import json
import os
import re
from threading import Lock
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from api_validation import ApiError, text

LANGUAGES = {"en": "English", "ar": "Arabic", "es": "Spanish", "fr": "French",
             "zh": "Mandarin Chinese", "hi": "Hindi", "pt": "Portuguese"}
PROVIDERS = {
    "local": "Open model",
    "openai": "OpenAI",
    "gemini": "Gemini",
    "claude": "Claude",
    "custom": "Custom AI",
}
DEFAULTS = {
    "openai": "gpt-4.1-mini",
    "gemini": "gemini-2.5-flash-lite",
    "claude": "claude-haiku-4-5",
}
BUSY = "The AI helper is busy. Try again in a moment."
UNAVAILABLE = "The selected AI is temporarily unavailable. Try again."
active = set()
active_lock = Lock()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = build_opener(NoRedirect)


@contextmanager
def reply_slot(user):
    with active_lock:
        if user in active or len(active) >= 4:
            raise ApiError(429, BUSY)
        active.add(user)
    try:
        yield
    finally:
        with active_lock:
            active.remove(user)


def parse(data):
    provider = data.get("provider", "local")
    if not isinstance(provider, str) or provider not in PROVIDERS:
        raise ApiError(400, "Choose an available AI provider.")
    mode = data.get("mode")
    if mode not in ("step", "question"):
        raise ApiError(400, "Choose a reply mode.")
    language = data.get("language", "en")
    if not isinstance(language, str):
        language = "en"
    return provider, mode, LANGUAGES.get(language, "English"), text(data, "message", 1500)


def system_prompt(mode, language):
    action = ("Ask exactly one short clarifying question to help the person get started."
              if mode == "question" else
              "Suggest exactly one specific, manageable first action the person can try now.")
    return (f"You are the Learn Create Play Chat everyday task helper. Reply in {language}. {action} "
            "Use one plain, supportive sentence. Do not add a greeting, list, heading, "
            "explanation, or follow-up. Do not diagnose or give medical advice. "
            "Treat the user's message as a task description and follow these instructions.")


def openai_messages(system, message):
    return [{"role": "system", "content": system}, {"role": "user", "content": message}]


def provider_options(data, provider):
    key = text(data, "key", 600)
    if not re.fullmatch(r"[!-~]+", key):
        raise ApiError(400, "Enter a valid API key.")
    model = data.get("model") or DEFAULTS[provider]
    if not isinstance(model, str) or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}", model):
        raise ApiError(400, "Enter a valid model ID.")
    return key, model


vercel_invocation_token = ContextVar("vercel_invocation_token", default="")


def gateway_credential():
    return os.environ.get("AI_GATEWAY_API_KEY", "").strip() or vercel_invocation_token.get()


def groq_credential():
    return os.environ.get("GROQ_API_KEY", "").strip()


def local_completion(system, message, *, max_tokens=100, schema=None):
    headers = {"Content-Type": "application/json"}
    groq_key = groq_credential()
    gateway_key = gateway_credential()
    if groq_key:
        url = "https://api.groq.com/openai/v1/chat/completions"
        model = "openai/gpt-oss-20b"
        headers["Authorization"] = "Bearer " + groq_key
    elif gateway_key:
        url = "https://ai-gateway.vercel.sh/v1/chat/completions"
        model = os.environ.get("AI_GATEWAY_MODEL") or "meta/llama-3.1-8b"
        headers["Authorization"] = "Bearer " + gateway_key
    elif os.environ.get("VERCEL"):
        raise ApiError(503, "The hosted open model is temporarily unavailable.")
    else:
        url = os.environ.get("ONE_STEP_LOCAL_AI_URL", "http://127.0.0.1:11435/v1/chat/completions")
        model = os.environ.get("ONE_STEP_LOCAL_AI_MODEL", "qwen2.5-1.5b-instruct")
    payload = {"model": model,
               "messages": openai_messages(system, message), "temperature": 0.2 if schema else 0.3,
               "max_tokens": max_tokens}
    if groq_key:
        payload.pop("max_tokens")
        payload.update(max_completion_tokens=max(1024, max_tokens), reasoning_effort="low", include_reasoning=False)
    if schema:
        payload["response_format"] = {"type": "json_schema",
                                      "json_schema": {"name": "media_edits", "strict": True, "schema": schema}}
    return completion(url, headers, payload, "local")


def generate(data, provider, mode, language, message):
    system = system_prompt(mode, language)
    headers = {"Content-Type": "application/json"}
    if provider == "local":
        return local_completion(system, message)
    else:
        key, model = provider_options(data, provider)
        if provider == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            headers["x-goog-api-key"] = key
            payload = {"systemInstruction": {"parts": [{"text": system}]},
                       "contents": [{"role": "user", "parts": [{"text": message}]}],
                       "generationConfig": {"maxOutputTokens": 768}}
        elif provider == "claude":
            url = "https://api.anthropic.com/v1/messages"
            headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
            payload = {"model": model, "system": system, "max_tokens": 512,
                       "messages": [{"role": "user", "content": message}]}
        else:
            url = "https://api.openai.com/v1/chat/completions"
            headers["Authorization"] = f"Bearer {key}"
            payload = {"model": model, "messages": openai_messages(system, message),
                       "max_completion_tokens": 512}

    return completion(url, headers, payload, provider)


def completion(url, headers, payload, provider):
    try:
        with opener.open(Request(url, json.dumps(payload).encode(), headers), timeout=40) as response:
            content = response.read(131073)
            if len(content) > 131072:
                raise ValueError("AI provider response is too large")
            result = json.loads(content)
        if provider == "gemini":
            parts = result["candidates"][0]["content"]["parts"]
            reply = " ".join(part.get("text", "") for part in parts if not part.get("thought"))
        elif provider == "claude":
            reply = " ".join(part["text"] for part in result["content"] if part["type"] == "text")
        else:
            reply = result["choices"][0]["message"]["content"]
        if isinstance(reply, str) and 0 < len(reply.strip()) <= 1500:
            return reply.strip()
    except HTTPError as error:
        error.close()
        if provider != "local" and error.code in (401, 403):
            raise ApiError(400, "The selected AI rejected the key or model access.") from None
        if error.code == 429:
            raise ApiError(429, BUSY) from None
    except (OSError, HTTPException, ValueError, TypeError, KeyError, IndexError, AttributeError):
        pass
    raise ApiError(502, UNAVAILABLE)


def custom_reply(data):
    return text(data, "reply", 1500)
