"""SQLAlchemy ORM models package.

Domain tables defined in docs/DESIGN.md (users, playlists, artists,
artist_source_mappings, user_tracked_artists, raw_articles, concerts,
notifications, llm_runs) will be imported here as each vertical slice lands
so Alembic autogenerate discovers them automatically.
"""
