"""UrlSafety : protection SSRF.

Toute URL visitée par le système (crawl direct, navigateur, redirections) passe par `check` :
- schéma http/https uniquement ;
- résolution DNS, puis refus si UNE des adresses est loopback, privée, link-local, réservée,
  multicast ou non spécifiée (évite qu'un nom public pointe vers le réseau interne) ;
- à rappeler à chaque redirection.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Callable
from urllib.parse import urlsplit, urlunsplit

from app.core.errors import AppError, ErrorCode

Resolver = Callable[[str], list[str]]


def _system_resolver(host: str) -> list[str]:
    infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    return sorted({info[4][0] for info in infos})


def _is_forbidden(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


class UrlSafety:
    def __init__(self, resolver: Resolver | None = None, *, allow_private: bool = False) -> None:
        # allow_private=True uniquement pour les tests sur serveur local, jamais en production.
        self._resolver = resolver or _system_resolver
        self._allow_private = allow_private
        self._cache: dict[str, bool] = {}

    @staticmethod
    def normalize(url: str) -> str:
        parts = urlsplit(url.strip())
        scheme = parts.scheme.lower()
        netloc = parts.netloc.lower()
        path = parts.path or "/"
        return urlunsplit((scheme, netloc, path, parts.query, ""))

    def check(self, url: str) -> str:
        normalized = self.normalize(url)
        parts = urlsplit(normalized)
        if parts.scheme not in ("http", "https"):
            raise AppError(ErrorCode.ssrf_blocked, f"Schéma refusé : {parts.scheme or 'absent'}")
        host = parts.hostname
        if not host:
            raise AppError(ErrorCode.ssrf_blocked, "URL sans hôte")
        if not self.host_allowed(host):
            raise AppError(ErrorCode.ssrf_blocked, f"Hôte non public refusé : {host}")
        return normalized

    def host_allowed(self, host: str) -> bool:
        if self._allow_private:
            return True
        if host in self._cache:
            return self._cache[host]
        try:
            ipaddress.ip_address(host.strip("[]"))
            addresses = [host.strip("[]")]
        except ValueError:
            try:
                addresses = self._resolver(host)
            except OSError as exc:
                raise AppError(ErrorCode.not_found, f"Résolution DNS impossible : {host}") from exc
        allowed = bool(addresses) and not any(_is_forbidden(a) for a in addresses)
        self._cache[host] = allowed
        return allowed

    async def acheck(self, url: str) -> str:
        return await asyncio.to_thread(self.check, url)
