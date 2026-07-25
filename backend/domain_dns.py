"""DNS TXT ownership challenge.

This module existed in the previous build but was never called — registration set
`domain_verified=True` unconditionally, so anyone could register `harvard.edu` and issue Harvard
degrees. It is now on the registration path.
"""

from __future__ import annotations

import logging
import re

import dns.exception
import dns.resolver

logger = logging.getLogger(__name__)

TXT_PREFIX = "trustcert-verify="

_DOMAIN_RE = re.compile(
    r"^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$"
)


def normalize_domain(raw: str) -> str:
    """Strip scheme, path, port, and trailing dots. Returns '' if the result isn't a domain."""
    d = (raw or "").strip().lower()
    d = re.sub(r"^[a-z][a-z0-9+.-]*://", "", d)
    d = d.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    d = d.split("@")[-1]           # tolerate someone pasting an email address
    d = d.split(":", 1)[0]         # strip port
    d = d.strip(".")
    if not d or len(d) > 253 or not _DOMAIN_RE.match(d):
        return ""
    return d


def challenge_hosts(domain: str) -> tuple[str, str]:
    """Preferred subdomain first, apex second — some DNS panels only allow apex TXT records."""
    d = domain.strip().lower().rstrip(".")
    return (f"_trustcert.{d}", d)


def domain_has_verification_txt(domain: str, token: str) -> bool:
    """True when a TXT record on the challenge hosts carries exactly `trustcert-verify=<token>`.

    Matches the full record value rather than a substring: a substring test would let an attacker
    on a shared domain append their own token to an existing record.
    """
    if not domain or not token:
        return False
    expected = f"{TXT_PREFIX}{token}"

    for host in challenge_hosts(domain):
        try:
            answers = dns.resolver.resolve(host, "TXT", lifetime=6)
        except (
            dns.resolver.NXDOMAIN,
            dns.resolver.NoAnswer,
            dns.resolver.NoNameservers,
            dns.resolver.LifetimeTimeout,
        ):
            continue
        except dns.exception.DNSException as e:
            logger.info("DNS TXT lookup failed for %s: %s", host, e)
            continue

        for rdata in answers:
            # A TXT record longer than 255 chars arrives as multiple strings that must be joined.
            joined = b"".join(
                s if isinstance(s, bytes) else s.encode() for s in rdata.strings
            ).decode("utf-8", errors="replace").strip().strip('"')
            if joined == expected:
                return True
    return False
