"""Samo AI core: chatbot, tools, retrieval, language processing and voice pipeline.

The backend depends only on `handle_message` and the models in `samo_ai.contract`.
"""

from typing import Any

__all__ = ["handle_message", "UserContext"]


def __getattr__(name: str) -> Any:
    """Import the public entry points lazily so submodules can import each other freely."""
    if name == "handle_message":
        from samo_ai.chat.engine import handle_message

        return handle_message
    if name == "UserContext":
        from samo_ai.contract import UserContext

        return UserContext
    raise AttributeError(name)
