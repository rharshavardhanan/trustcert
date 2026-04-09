"""DNS TXT checks for domain ownership (TrustCert verification challenge)."""

from __future__ import annotations

import logging

import dns.exception
import dns.resolver

logger = logging.getLogger(__name__)

# Try dedicated subdomain first, then apex (some DNS panels only allow apex TXT).
def _txt_hosts(domain: str) -> tuple[str, str]:
    d = domain.strip().lower().rstrip(".")
    return (f"_trustcert.{d}", d)


def domain_has_verification_txt(domain: str, token: str) -> bool:
    """
    True if any TXT on _trustcert.<domain> or <domain> contains exactly:
    trustcert-verify=<token>
    """
    expected = f"trustcert-verify={token}"
    for host in _txt_hosts(domain):
        try:
            answers = dns.resolver.resolve(host, "TXT", lifetime=10)
            for rdata in answers:
                for raw in rdata.strings:
                    s = raw.decode("utf-8") if isinstance(raw, bytes) else raw
                    s = s.strip().strip('"')
                    if s == expected or expected in s:
                        return True
        except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer, dns.resolver.NoNameservers):
            continue
        except dns.exception.DNSException as e:
            logger.info("DNS lookup %s: %s", host, e)
            continue
    return False
