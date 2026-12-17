"""Script to create the MySQL database if it doesn't already exist."""

import asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from app.config import get_settings
from app.core.logging import logger


async def create_database_if_not_exists():
    settings = get_settings()
    pwd_part = f":{settings.DB_PASSWORD}" if settings.DB_PASSWORD else ""
    # Connect to the MySQL server directly without database selection
    server_url = f"mysql+asyncmy://{settings.DB_USER}{pwd_part}@{settings.DB_HOST}:{settings.DB_PORT}"

    logger.info(f"Connecting to MySQL server at {settings.DB_HOST}:{settings.DB_PORT}...")
    engine = create_async_engine(server_url, isolation_level="AUTOCOMMIT")

    try:
        async with engine.connect() as conn:
            query = text(
                f"CREATE DATABASE IF NOT EXISTS `{settings.DB_NAME}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            )
            await conn.execute(query)
            logger.info(f"Database '{settings.DB_NAME}' created or already exists.")
    except Exception as exc:
        logger.error(f"Failed to create database '{settings.DB_NAME}': {exc}")
        raise
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(create_database_if_not_exists())
