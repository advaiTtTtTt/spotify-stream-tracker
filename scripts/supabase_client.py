"""Lightweight Supabase PostgREST client and environment loader."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import requests


def load_local_env(env_path: Optional[Path] = None) -> None:
    """Load environment variables from .env if python-dotenv is available."""
    try:
        from dotenv import load_dotenv
    except ImportError:
        return

    candidate = env_path or (Path(__file__).resolve().parent.parent / ".env")
    if candidate.exists():
        load_dotenv(candidate, override=False)


class SupabaseAPIError(RuntimeError):
    """Raised when a Supabase PostgREST request fails."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(f"Supabase REST error ({status_code}): {message}")
        self.status_code = status_code
        self.message = message


class SupabaseRestClient:
    """Minimal, dependency-light Supabase PostgREST client using service-role auth."""

    def __init__(
        self,
        url: str,
        service_role_key: str,
        timeout_sec: int = 20,
        session: Optional[requests.Session] = None,
    ) -> None:
        if not url or not service_role_key:
            raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.")
        self.base_url = url.rstrip("/") + "/rest/v1"
        self.timeout_sec = timeout_sec
        self.session = session or requests.Session()
        self.default_headers = {
            "apikey": service_role_key,
            "Content-Type": "application/json",
        }
        # Legacy JWT service_role keys require Authorization: Bearer <jwt>;
        # new Supabase sb_secret_* keys must ONLY be passed in the apikey header.
        if service_role_key.startswith("eyJ"):
            self.default_headers["Authorization"] = f"Bearer {service_role_key}"

    def select(
        self,
        table: str,
        columns: str = "*",
        filters: Optional[Dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
        page_size: int = 1000,
    ) -> List[Dict[str, Any]]:
        """Query rows from a Supabase table via PostgREST (auto-paginated)."""
        params: Dict[str, str] = {"select": columns}
        if filters:
            params.update(filters)
        if order:
            params["order"] = order

        if limit is not None:
            params["limit"] = str(limit)
            resp = self.session.get(
                f"{self.base_url}/{table}",
                headers=self.default_headers,
                params=params,
                timeout=self.timeout_sec,
            )
            if not resp.ok:
                raise SupabaseAPIError(resp.status_code, resp.text)
            return resp.json()

        all_rows: List[Dict[str, Any]] = []
        offset = 0
        # Ensure deterministic page boundaries when ordering by non-unique columns
        effective_order = order
        if effective_order and "," not in effective_order and table in ("daily_streams", "fetch_logs"):
            direction = ".desc" if ".desc" in effective_order else ".asc"
            effective_order = f"{effective_order},id{direction}"
        elif effective_order and "," not in effective_order and table == "tracks":
            effective_order = f"{effective_order},spotify_track_id.asc"
        if effective_order:
            params["order"] = effective_order

        while True:
            page_params = {**params, "limit": str(page_size), "offset": str(offset)}
            resp = self.session.get(
                f"{self.base_url}/{table}",
                headers=self.default_headers,
                params=page_params,
                timeout=self.timeout_sec,
            )
            if not resp.ok:
                raise SupabaseAPIError(resp.status_code, resp.text)
            batch = resp.json()
            all_rows.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size
        return all_rows

    def upsert(
        self,
        table: str,
        rows: List[Dict[str, Any]],
        on_conflict: str,
        batch_size: int = 100,
    ) -> List[Dict[str, Any]]:
        """Upsert rows in batches using PostgREST merge-duplicates."""
        if not rows:
            return []

        results: List[Dict[str, Any]] = []
        headers = {
            **self.default_headers,
            "Prefer": "resolution=merge-duplicates,return=representation",
        }

        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            resp = self.session.post(
                f"{self.base_url}/{table}",
                headers=headers,
                params={"on_conflict": on_conflict},
                json=chunk,
                timeout=self.timeout_sec,
            )
            if not resp.ok:
                raise SupabaseAPIError(resp.status_code, resp.text)
            if resp.text.strip():
                results.extend(resp.json())
        return results

    def insert(
        self,
        table: str,
        rows: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Insert one or more rows into a Supabase table."""
        if not rows:
            return []

        headers = {
            **self.default_headers,
            "Prefer": "return=representation",
        }
        resp = self.session.post(
            f"{self.base_url}/{table}",
            headers=headers,
            json=rows,
            timeout=self.timeout_sec,
        )
        if not resp.ok:
            raise SupabaseAPIError(resp.status_code, resp.text)
        return resp.json() if resp.text.strip() else []


def build_supabase_client_from_env() -> SupabaseRestClient:
    """Instantiate a SupabaseRestClient from environment variables."""
    load_local_env()
    url = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    return SupabaseRestClient(url=url, service_role_key=key)
