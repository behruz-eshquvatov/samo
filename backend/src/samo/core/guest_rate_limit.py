from collections import OrderedDict
from time import monotonic

from fastapi import Request

from samo.core.errors import ApiError


class GuestRateLimit:
    """Local safeguard. Shared quotas across replicas belong at the reverse proxy."""

    def __init__(self, limit: int, max_clients: int = 4096):
        self.limit = limit
        self.max_clients = max_clients
        self.clients: OrderedDict[tuple[str, str], tuple[float, int]] = OrderedDict()

    def check(self, request: Request, operation: str) -> None:
        peer = request.client.host if request.client else "unknown"
        key = (peer, operation)
        now = monotonic()
        while self.clients and next(iter(self.clients.values()))[0] <= now:
            self.clients.popitem(last=False)
        if key not in self.clients and len(self.clients) >= self.max_clients:
            raise ApiError(429, "guest_rate_limited", "Try again in one minute.")
        expires, count = self.clients.get(key, (now + 60, 0))
        if count >= self.limit:
            raise ApiError(429, "guest_rate_limited", "Try again in one minute.")
        self.clients[key] = (expires, count + 1)
