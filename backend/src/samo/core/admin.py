from hashlib import sha256
from hmac import compare_digest
from typing import Annotated

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from samo.core.errors import ApiError

StaffBearer = Annotated[
    HTTPAuthorizationCredentials | None,
    Security(HTTPBearer(auto_error=False, scheme_name="StaffBearer")),
]


async def require_admin(request: Request, credentials: StaffBearer) -> str:
    if credentials is not None and len(credentials.credentials) <= 256:
        digest = sha256(credentials.credentials.encode()).hexdigest()
        for staff_id, expected in request.app.state.settings.admin_token_hashes.items():
            if compare_digest(digest, expected.get_secret_value()):
                if staff_id in request.app.state.settings.staff_read_only_ids:
                    raise ApiError(
                        403, "admin_role_required", "Content administrator access is required."
                    )
                return staff_id
    raise ApiError(401, "invalid_admin_credentials", "A valid staff credential is required.")


AuthenticatedAdmin = Annotated[str, Depends(require_admin)]
