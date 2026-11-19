from alembic import context
from sqlalchemy import create_engine, pool

from samo.core.config import Settings
from samo.modules.guests.models import GuestSession

database_url = Settings().database_url
target_metadata = GuestSession.metadata

if context.is_offline_mode():
    context.configure(url=database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = create_engine(database_url, poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
