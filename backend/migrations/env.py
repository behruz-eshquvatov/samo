from alembic import context
from sqlalchemy import create_engine, pool

from samo.core.config import Settings
from samo.modules.guests.models import GuestSession
from samo.modules.places.models import Place
from samo.modules.planning.models import PlanRequest
from samo.modules.stays.models import StayListing

database_url = Settings().database_url
target_metadata = GuestSession.metadata
assert Place.metadata is StayListing.metadata is PlanRequest.metadata is target_metadata


def include_name(name, type_, _parent_names):
    return type_ != "table" or name != "spatial_ref_sys"


if context.is_offline_mode():
    context.configure(url=database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = create_engine(database_url, poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata, include_name=include_name
        )
        with context.begin_transaction():
            context.run_migrations()
