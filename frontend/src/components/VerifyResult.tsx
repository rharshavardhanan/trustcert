/**
 * The verdict, posted.
 *
 * Ordering principle is unchanged from the previous build: the plain-language answer first and
 * large, the evidence below it, the cryptographic detail collapsed. What changed is that the
 * answer is now a word on flaps rather than a coloured icon — the board states REAL, ALTERED or
 * WITHDRAWN in letters, so the verdict survives greyscale, colour blindness and a photograph of
 * someone's screen. Colour is confirmation, never the message.
 *
 * "Withdrawn" is still deliberately not styled as an error. The certificate was genuinely issued
 * and its signature is intact; the institution retracted it afterwards. Posting that in the same
 * red as a forgery would misinform the person reading it.
 */

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { useState } from "react";
import type { VerifyResult as Result } from "../lib/types";
import { Board, postedStatus } from "./Board";
import { FlapText } from "./Flap";

function formatDate(iso?: string): string {
  if (!iso) return "Not set";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

/** A scored data row on the board. Label left in signage caps, value right. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="board-row grid gap-1 px-4 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4 sm:px-6">
      <dt className="signage pt-0.5 text-[var(--board-ink-2)]">{label}</dt>
      <dd className="text-[15px] text-[var(--board-ink)]">{children}</dd>
    </div>
  );
}

export function VerifyResultView({ result }: { result: Result }) {
  const reduce = useReducedMotion();
  const [showDetail, setShowDetail] = useState(false);
  const posted = postedStatus(result.status);

  const isGood = result.status === "VERIFIED" || result.status === "EXPIRED";

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.2, 0.9, 0.15, 1] }}
      aria-live="polite"
    >
      <Board title="Verification result" note={result.cert_id}>
        <div className="px-4 py-6 sm:px-6">
          <FlapText size="lg" tone={posted.boardTone} label={posted.word}>
            {posted.word}
          </FlapText>
          <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-[var(--board-ink)]">
            {posted.gloss}
          </p>
          {result.message && (
            <p className="mt-2 max-w-[62ch] text-[13px] leading-relaxed text-[var(--board-ink-2)]">
              {result.message}
            </p>
          )}
        </div>

        <dl>
          {isGood && (
            <>
              <Row label="Awarded to">
                <span className="font-semibold">{result.recipient_name}</span>
              </Row>
              <Row label="Credential">{result.course}</Row>
              <Row label="Result">{result.grade}</Row>
              <Row label="Issued by">
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  {result.institution}
                  {result.domain_verified && result.institution_domain && (
                    <span
                      className="signage border px-1.5 py-0.5"
                      style={{ color: "var(--real-board)", borderColor: "var(--real-board)" }}
                    >
                      {result.institution_domain} verified
                    </span>
                  )}
                </span>
              </Row>
              <Row label="Issued on">{formatDate(result.issued_at)}</Row>
              {result.valid_until && <Row label="Valid until">{formatDate(result.valid_until)}</Row>}
              <Row label="Recipient ID">
                <span className="code text-[13px] text-[var(--board-ink-2)]">
                  {result.recipient_id}
                </span>
              </Row>
            </>
          )}

          {result.status === "REVOKED" && (
            <>
              <Row label="Awarded to">{result.recipient_name}</Row>
              <Row label="Credential">{result.course}</Row>
              <Row label="Issued by">{result.institution}</Row>
              <Row label="Withdrawn on">{formatDate(result.revoked_at)}</Row>
              <Row label="Stated reason">{result.revocation_reason}</Row>
            </>
          )}
        </dl>

        {result.status === "TAMPERED" && (
          <div className="board-row space-y-4 px-4 py-5 sm:px-6">
            <p className="max-w-[62ch] text-[14px] leading-relaxed text-[var(--board-ink-2)]">
              The details stored against this code no longer match what{" "}
              {result.institution ?? "the institution"} originally signed. Treat the document as
              unreliable and contact the institution directly.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <CheckRow ok={result.hash_matches} label="Contents unchanged" />
              <CheckRow ok={result.signature_valid} label="Institution signature" />
            </div>
          </div>
        )}

        {(result.status === "NOT_FOUND" || result.status === "ISSUER_NOT_FOUND") && (
          <div className="board-row px-4 py-5 sm:px-6">
            <p className="max-w-[62ch] text-[14px] leading-relaxed text-[var(--board-ink-2)]">
              Nothing has ever been issued under{" "}
              <span className="code text-[var(--board-ink)]">{result.cert_id}</span>. Check for a
              typo. If the document looks official, the institution may not use TrustCert, or the
              document may be fabricated.
            </p>
          </div>
        )}

        {/* The proof. Collapsed because almost nobody needs it, present because the verdict above
            is worthless if it cannot be checked. */}
        {(result.payload_hash || result.public_key || result.chain_hash) && (
          <div className="board-row">
            <button
              type="button"
              onClick={() => setShowDetail((v) => !v)}
              aria-expanded={showDetail}
              className="signage flex w-full items-center justify-between gap-2 px-4 py-4 text-left
                text-[var(--board-ink-2)] transition-colors hover:text-[var(--board-ink)] sm:px-6"
            >
              How this was checked
              <span aria-hidden className="text-[14px] leading-none">
                {showDetail ? "–" : "+"}
              </span>
            </button>

            {showDetail && (
              <div className="space-y-5 px-4 pb-6 sm:px-6">
                <p className="max-w-[62ch] text-[13px] leading-relaxed text-[var(--board-ink-2)]">
                  The institution signed this certificate with a private key held on their own
                  device. We store only the matching public key, so we can confirm a signature but
                  could never produce one.
                </p>

                <div className="grid gap-2 sm:grid-cols-2">
                  <CheckRow ok={result.hash_matches} label="Contents unchanged since signing" />
                  <CheckRow ok={result.signature_valid} label="Signature matches the institution" />
                </div>

                {result.payload_hash && (
                  <Detail label="Content fingerprint">{result.payload_hash}</Detail>
                )}
                {result.recomputed_hash && result.recomputed_hash !== result.payload_hash && (
                  <Detail label="Recomputed now">{result.recomputed_hash}</Detail>
                )}
                {result.stored_hash && (
                  <Detail label="Stored fingerprint">{result.stored_hash}</Detail>
                )}
                {result.chain_hash && (
                  <Detail label="Revocation log entry">{result.chain_hash}</Detail>
                )}
                {result.public_key && (
                  <Detail label="Institution public key">{result.public_key.trim()}</Detail>
                )}
              </div>
            )}
          </div>
        )}
      </Board>
    </motion.div>
  );
}

/**
 * A single pass/fail check. The word carries the state; the colour agrees with it. A bare
 * coloured dot would put the whole meaning in hue.
 */
function CheckRow({ ok, label }: { ok?: boolean; label: string }) {
  const good = ok !== false;
  const tone = good ? "var(--real-board)" : "var(--altered-board)";
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-[var(--radius-flap)] px-3 py-2.5"
      style={{ background: "var(--board-hinge)" }}
    >
      <span className="text-[13px] text-[var(--board-ink)]">{label}</span>
      <span className="signage shrink-0" style={{ color: tone }}>
        {good ? "Pass" : "Fail"}
      </span>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="signage mb-1.5 text-[var(--board-ink-2)]">{label}</p>
      <p
        className="code rounded-[var(--radius-flap)] p-3 text-[11.5px] leading-relaxed whitespace-pre-wrap"
        style={{ background: "var(--board-hinge)", color: "var(--board-ink-2)" }}
      >
        {children}
      </p>
    </div>
  );
}
