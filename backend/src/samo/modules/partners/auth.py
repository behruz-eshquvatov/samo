from hashlib import sha256
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import ApiError
from samo.modules.partners.models import Partner, PartnerStaff

PartnerBearer = Annotated[
    HTTPAuthorizationCredentials | None,
    Security(HTTPBearer(auto_error=False, scheme_name="PartnerBearer")),
]


class PartnerPrincipal(BaseModel):
    staff_id: UUID
    partner_id: UUID
    email: str
    name: str
    role: str


async def require_partner(
    request: Request, db: Database, credentials: PartnerBearer
) -> PartnerPrincipal:
    if credentials is not None and len(credentials.credentials) <= 256:
        digest = sha256(credentials.credentials.encode()).hexdigest()
        query = (
            select(PartnerStaff, Partner)
            .join(Partner, Partner.id == PartnerStaff.partner_id)
            .where(PartnerStaff.token_hash == digest, PartnerStaff.is_active.is_(True))
        )
        row = (await db.execute(query)).first()
        if row is not None:
            staff, partner = row
            if partner.status == "suspended":
                raise ApiError(403, "partner_suspended", "Partner organization is suspended.")
            return PartnerPrincipal(
                staff_id=staff.id,
                partner_id=partner.id,
                email=staff.email,
                name=staff.name,
                role=staff.role,
            )

    raise ApiError(
        401, "invalid_partner_credentials", "A valid partner staff credential is required."
    )


AuthenticatedPartner = Annotated[PartnerPrincipal, Depends(require_partner)]
