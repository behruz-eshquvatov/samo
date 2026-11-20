from alembic import context
from sqlalchemy import create_engine, pool

from samo.core.config import Settings
from samo.modules.guests.devices import PushDevice
from samo.modules.guests.models import GuestSession
from samo.modules.guides.media import MediaAsset
from samo.modules.guides.models import ContentCreation, Guide
from samo.modules.language.history import AssistantConversation
from samo.modules.places.imports import PlaceImport
from samo.modules.places.models import Place
from samo.modules.places.photos import PlacePhoto
from samo.modules.planning.models import PlanRequest
from samo.modules.platform.editorial_catalog import Experience, Station
from samo.modules.stays.models import StayListing
from samo.modules.trips.models import Trip

database_url = Settings().database_url
target_metadata = GuestSession.metadata
assert all(
    model.metadata is target_metadata
    for model in (
        Place,
        StayListing,
        PlanRequest,
        Trip,
        Guide,
        ContentCreation,
        MediaAsset,
        PlacePhoto,
        PlaceImport,
        Station,
        Experience,
        AssistantConversation,
        PushDevice,
    )
)


def include_name(name, type_, _parent_names):
    return type_ != "table" or name not in {"spatial_ref_sys", "topology", "layer"}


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
