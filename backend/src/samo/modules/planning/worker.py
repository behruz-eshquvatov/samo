import argparse
import asyncio
import logging

import httpx
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from samo.core.config import Settings
from samo.core.db import create_database_engine
from samo.modules.places.imports import process_next_import
from samo.modules.planning.generator import generate_options
from samo.modules.planning.queue import claim_next, finish_claim
from samo.modules.planning.schemas import PlanInput
from samo.modules.transport.directions import DirectionsProvider, OSRMDirections
from samo.modules.transport.intercity import IntercityDirectory
from samo.modules.transport.rail import TransportProvider
from samo.modules.trips.replan_generator import generate_replan
from samo.modules.trips.replan_schemas import ReplanJobInput

logger = logging.getLogger(__name__)


async def process_next_plan(
    sessions: async_sessionmaker[AsyncSession],
    transport: TransportProvider,
    directions: DirectionsProvider | None = None,
) -> bool:
    async with sessions.begin() as db:
        claim = await claim_next(db)
    if claim is None:
        return False

    try:
        async with asyncio.timeout(45), sessions() as db:
            if claim.kind == "replan":
                replan = ReplanJobInput.from_payload(claim.payload)
                result = await generate_replan(db, claim.guest_id, replan, transport, directions)
            else:
                plan = PlanInput.model_validate(claim.payload)
                result = await generate_options(
                    db, transport, claim.request_id, plan, directions=directions
                )
    except Exception as error:
        # Validation/provider exceptions may carry the guest's itinerary.
        logger.warning(
            "Planning job %s failed on attempt %s (%s)",
            claim.request_id,
            claim.attempt,
            type(error).__name__,
        )
        result = None

    async with sessions.begin() as db:
        await finish_claim(db, claim, result)
    return True


async def run_worker(settings: Settings, *, once: bool) -> None:
    engine = create_database_engine(settings.database_url)
    try:
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        transport = IntercityDirectory(settings)
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            directions = OSRMDirections(client, settings)
            if once:
                if not await process_next_plan(sessions, transport, directions):
                    await process_next_import(sessions)
                return
            while True:
                try:
                    plan_processed = await process_next_plan(sessions, transport, directions)
                    import_processed = await process_next_import(sessions)
                    if plan_processed or import_processed:
                        continue
                except SQLAlchemyError as error:
                    logger.warning("Planning queue unavailable (%s)", type(error).__name__)
                await asyncio.sleep(1)
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Process pending Samo planning and place import jobs."
    )
    parser.add_argument(
        "--once", action="store_true", help="Process one available request and exit."
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    try:
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(run_worker(Settings(), once=args.once))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
