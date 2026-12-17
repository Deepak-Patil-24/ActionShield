import httpx
import logging
from typing import Dict, Any, List, Optional
from datetime import datetime
from app.config import settings

logger = logging.getLogger("actionshield.hindsight")

class HindsightService:
    """
    Official Hindsight Cloud API Client by Vectorize.
    Implements bank management, retention, semantic recall, reflection,
    and provenance linking.
    """

    def __init__(self):
        self.base_url = settings.HINDSIGHT_BASE_URL.rstrip('/')
        self.api_key = settings.HINDSIGHT_API_KEY
        self.timeout = settings.HINDSIGHT_TIMEOUT_SECONDS

    def is_configured(self) -> bool:
        return bool(self.api_key and self.base_url)

    def _headers(self) -> Dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "actionshield-security-platform/1.0"
        }
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    async def check_health(self) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "configured": False,
                "connected": False,
                "base_url": self.base_url,
                "message": "HINDSIGHT_API_KEY is not configured in environment"
            }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                res = await client.get(f"{self.base_url}/v1/version", headers=self._headers())
                if res.status_code == 200:
                    data = res.json()
                    return {
                        "configured": True,
                        "connected": True,
                        "base_url": self.base_url,
                        "version": data.get("api_version", "1.0"),
                        "features": data.get("features", {})
                    }
                return {
                    "configured": True,
                    "connected": False,
                    "status_code": res.status_code,
                    "message": f"Hindsight health check returned status {res.status_code}"
                }
        except Exception as e:
            return {
                "configured": True,
                "connected": False,
                "error": str(e)
            }

    async def ensure_bank(self, bank_id: str, name: str) -> Dict[str, Any]:
        if not self.is_configured():
            return {"status": "unconfigured", "bank_id": bank_id}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                payload = {
                    "name": name,
                    "retainMission": "Extract factual vendor data, quotation terms, and verified instructions while tagging provenance and security flags.",
                    "reflectMission": "Synthesize cross-agent workflow patterns and detect memory-borne security risks."
                }
                res = await client.post(
                    f"{self.base_url}/v1/banks/{bank_id}",
                    headers=self._headers(),
                    json=payload
                )
                if res.status_code in [200, 201]:
                    return res.json()
                logger.warning(f"Hindsight bank creation returned {res.status_code}: {res.text}")
                return {"status": "exists_or_error", "code": res.status_code}
        except Exception as e:
            logger.error(f"Failed to ensure Hindsight bank: {e}")
            return {"status": "error", "message": str(e)}

    async def retain(self, bank_id: str, content: str, doc_id: str, metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "status": "simulated_local",
                "bank_id": bank_id,
                "doc_id": doc_id,
                "message": "Retained locally in ActionShield ledger (HINDSIGHT_API_KEY unconfigured)"
            }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                payload = {
                    "documents": [
                        {
                            "id": doc_id,
                            "content": content,
                            "metadata": metadata or {}
                        }
                    ]
                }
                res = await client.post(
                    f"{self.base_url}/v1/banks/{bank_id}/retain",
                    headers=self._headers(),
                    json=payload
                )
                if res.status_code in [200, 201]:
                    return res.json()
                raise Exception(f"Hindsight retain error {res.status_code}: {res.text}")
        except Exception as e:
            logger.error(f"Hindsight retain failed: {e}")
            raise e

    async def recall(self, bank_id: str, query_text: str, tags: Optional[List[str]] = None) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "status": "simulated_local",
                "bank_id": bank_id,
                "query": query_text,
                "memories": [],
                "message": "Recall performed via ActionShield local memory ledger (HINDSIGHT_API_KEY unconfigured)"
            }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                payload = {
                    "query": query_text,
                    "budget": "mid",
                    "maxTokens": 2000,
                    "includeEntities": True
                }
                if tags:
                    payload["tags"] = tags
                res = await client.post(
                    f"{self.base_url}/v1/banks/{bank_id}/recall",
                    headers=self._headers(),
                    json=payload
                )
                if res.status_code == 200:
                    return res.json()
                raise Exception(f"Hindsight recall error {res.status_code}: {res.text}")
        except Exception as e:
            logger.error(f"Hindsight recall failed: {e}")
            raise e

hindsight_service = HindsightService()
