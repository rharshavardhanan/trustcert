import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Board, BoardColumns, BoardRow } from "../components/Board";
import { FlapEmpty, FlapText } from "../components/Flap";
import { Button } from "../components/ui";

export function LandingPage() {
  return (
    <>
      <Hero />
      <Custody />
      <Sequence />
      <Film />
      <Institutions />
    </>
  );
}

/* =============================================================================================
   Hero.

   The board is the thesis. A stranger reads the question in the heading, then watches the board
   post real verdicts against demonstration certificates, and the query row is the primary action
   sitting inside the board's own vocabulary rather than bolted on as a hero button.
   ============================================================================================= */

/**
 * Demonstration rows. These are fixtures, not activity: the board header says DEMONSTRATION and
 * the note below the board says so in words. The project has no users and the page must not
 * imply otherwise.
 */
const DEMO_ROWS = [
  {
    code: "TC-4QK2-8H7M",
    recipient: "P. RAGHUNATHAN",
    institution: "ASHFIELD UNIVERSITY",
    word: "REAL",
    tone: "var(--real-board)",
    gloss: "Signed by the institution, and not a character has changed since.",
  },
  {
    code: "TC-7XB1-2D9P",
    recipient: "P. RAGHUNATHAN",
    institution: "ASHFIELD UNIVERSITY",
    word: "ALTERED",
    tone: "var(--altered-board)",
    gloss: "The same certificate, with the result edited. The signature no longer fits.",
  },
  {
    code: "TC-5RM8-3J4K",
    recipient: "T. OKONKWO",
    institution: "MERIDIAN POLYTECHNIC",
    word: "WITHDRAWN",
    tone: "var(--withdrawn-board)",
    gloss: "Genuinely issued, then withdrawn by the institution that issued it.",
  },
] as const;

function Hero() {
  const [i, setI] = useState(0);
  const navigate = useNavigate();
  const [code, setCode] = useState("");

  // The board updates the way a station board updates: one row at a time, on its own clock.
  // The interval has to clear the settle — the longest string takes roughly a second to finish
  // clattering — and then hold still long enough to actually be read. At 3.8s the row spent a
  // third of its life mid-flip and never looked at rest.
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % DEMO_ROWS.length), 5600);
    return () => clearInterval(t);
  }, []);

  const row = DEMO_ROWS[i];

  return (
    <section className="mx-auto max-w-6xl px-5 pt-12 pb-20 lg:pt-16">
      <div>
        <p className="signage text-[var(--ink-3)]">Certificate verification</p>
        <h1
          className="mt-4 max-w-3xl text-[2.6rem] leading-[0.98] font-semibold tracking-[-0.035em]
            sm:text-6xl lg:text-[4.25rem]"
        >
          Is that certificate real?
        </h1>
        <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-[var(--ink-2)]">
          Drop in a degree, transcript or training certificate. The code on it is read on your own
          device, checked against the institution&rsquo;s signature, and posted as one of three
          states.
        </p>
      </div>

      <div className="mt-10">
        <div style={{ ["--board-cols" as string]: "minmax(0,1fr)" }}>
          <Board title="Certificate status" note="Demonstration">
            {/* Wide layout: the full row, as a board reads. */}
            {/* The institution column is the widest string on the board ("ASHFIELD UNIVERSITY" is
                19 cells), so it gets the larger fraction. At an even 1fr it wrapped mid-word. */}
            <div
              className="hidden lg:block"
              // Twelve code cells need ~216px, so the first column is sized to hold them on one
              // line rather than wrapping two characters onto a second row.
              style={{ ["--board-cols" as string]: "14rem 1fr 1.4fr auto" }}
            >
              <BoardColumns>
                <span>Code</span>
                <span>Recipient</span>
                <span>Institution</span>
                <span className="text-right">Status</span>
              </BoardColumns>
              <BoardRow>
                <FlapText key={`c${i}`} size="sm" tone="var(--board-ink-2)">
                  {row.code}
                </FlapText>
                <FlapText key={`r${i}`} size="sm">
                  {row.recipient}
                </FlapText>
                <FlapText key={`n${i}`} size="sm" tone="var(--board-ink-2)">
                  {row.institution}
                </FlapText>
                <div className="flex justify-end">
                  <FlapText key={`s${i}`} size="lg" tone={row.tone}>
                    {row.word}
                  </FlapText>
                </div>
              </BoardRow>
            </div>

            {/* Narrow layout: a board too small for columns posts the verdict and the code only. */}
            <div className="lg:hidden">
              <div className="board-row flex flex-col gap-3 px-4 py-5">
                <FlapText key={`ms${i}`} size="md" tone={row.tone}>
                  {row.word}
                </FlapText>
                <FlapText key={`mc${i}`} size="sm" tone="var(--board-ink-2)">
                  {row.code}
                </FlapText>
              </div>
            </div>

            <p
              className="board-row px-4 py-3.5 text-[13px] leading-relaxed sm:px-6"
              style={{ color: "var(--board-ink-2)" }}
            >
              {row.gloss}
            </p>

            {/* The query row: the board's own input, and the page's primary action. */}
            <form
              className="board-row flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6"
              onSubmit={(e) => {
                e.preventDefault();
                const v = code.trim().toUpperCase();
                navigate(v ? `/verify/${encodeURIComponent(v)}` : "/verify");
              }}
            >
              <label htmlFor="hero-code" className="signage shrink-0 text-[var(--board-ink-2)]">
                Enter a code
              </label>
              <input
                id="hero-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="TC-0000-0000"
                autoCapitalize="characters"
                spellCheck={false}
                className="code h-11 min-w-0 flex-1 rounded-[var(--radius-flap)] border border-[var(--board-rule)]
                  bg-[var(--board-hinge)] px-3 text-[15px] tracking-[0.08em] text-[var(--board-ink)]
                  placeholder:text-[#5d6165] focus:border-[var(--amber)] focus:outline-none"
              />
              <Button type="submit" size="md" className="shrink-0">
                Check it
              </Button>
            </form>
          </Board>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-[var(--ink-3)]">
          The rows above are demonstration certificates issued to fictional people at fictional
          institutions. TrustCert is a student project and has no real users.{" "}
          <Link to="/verify" className="text-[var(--ink)] underline underline-offset-4">
            Check one yourself
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

/* =============================================================================================
   Custody — the empty flap.

   The product's real security claim is an incapacity, so it is shown as one. The board holds a
   fingerprint for the institution and physically nothing for us: an absence is a far stronger
   argument than a sentence promising good behaviour.
   ============================================================================================= */

function Custody() {
  return (
    <section className="border-y border-[var(--rule)] bg-[var(--concourse-sunken)]">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <div>
          <h2 className="max-w-2xl text-3xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[2.75rem]">
            A board cannot post what it was never given.
          </h2>
        </div>

        <div className="mt-9">
          <div style={{ ["--board-cols" as string]: "1fr auto" }}>
            <Board title="Signing key custody">
              <div className="px-4 py-5 sm:px-6">
                <p className="signage text-[var(--board-ink-2)]">Ashfield University</p>
                <div className="mt-2.5">
                  <FlapText size="sm" tone="var(--board-ink)">
                    9F2C-A18E-77B0-4DD1
                  </FlapText>
                </div>
                <p className="mt-2.5 text-[13px] text-[var(--board-ink-2)]">
                  Holds the signing key. It was created in their browser and has never left it.
                </p>
              </div>

              <div className="board-row px-4 py-5 sm:px-6">
                <p className="signage text-[var(--board-ink-2)]">TrustCert</p>
                <div className="mt-2.5">
                  <FlapEmpty cells={19} size="sm" />
                </div>
                <p className="mt-2.5 text-[13px] text-[var(--board-ink-2)]">
                  Holds nothing. Empty slots, not a redaction.
                </p>
              </div>
            </Board>
          </div>
        </div>

        <div>
          <p className="mt-8 max-w-2xl text-[1.05rem] leading-relaxed text-[var(--ink-2)]">
            We store the public half of each institution&rsquo;s key and nothing else. If this
            entire database leaked tomorrow, nobody — including us — could produce a single forged
            certificate with it. That is not a promise about our conduct. It is a statement about
            what we are able to do.
          </p>
        </div>
      </div>
    </section>
  );
}

/* =============================================================================================
   Sequence — the order of operations, as ruled rows.

   Ordered stages, so the sequence itself is the information. Set as scored rows on the concourse
   rather than as three matching cards, and labelled by moment rather than numbered.
   ============================================================================================= */

const STAGES = [
  {
    when: "On issue",
    title: "The institution signs it, on their own machine",
    body: "A registrar generates a signing key inside their browser. It is used there and stored there. We receive the signature and the public half of the key, never the key itself.",
  },
  {
    when: "On check",
    title: "Your device reads the code, not our server",
    body: "The QR code or printed reference is extracted from your file in the browser. Only that short code travels to us, which is how a private transcript stays private while being checked.",
  },
  {
    when: "On answer",
    title: "The signature either fits, or it does not",
    body: "We recompute the certificate's fingerprint and test it against the institution's public key. A single altered character breaks the fit. There is no partial result to report.",
  },
];

function Sequence() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <div>
        <h2 className="text-3xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[2.75rem]">
          How the check runs
        </h2>
      </div>

      <div className="mt-12">
        {STAGES.map((stage) => (
          <div key={stage.when}>
            <div
              className="grid gap-x-8 gap-y-3 border-t border-[var(--rule)] py-8
                md:grid-cols-[9rem_minmax(0,1fr)]"
            >
              <p className="signage pt-1 text-[var(--ink-3)]">{stage.when}</p>
              <div className="max-w-[60ch]">
                <h3 className="text-xl font-semibold tracking-[-0.02em] sm:text-[1.6rem]">
                  {stage.title}
                </h3>
                <p className="mt-3 leading-relaxed text-[var(--ink-2)]">{stage.body}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* =============================================================================================
   The film — real evidence that exists in the repository, so it is shown rather than described.
   ============================================================================================= */

function Film() {
  return (
    <section className="border-y border-[var(--rule)] bg-[var(--concourse-sunken)]">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-[minmax(0,1fr)_1.15fr]">
        <div>
          <p className="signage text-[var(--ink-3)]">Forty-three seconds</p>
          <h2 className="mt-4 text-3xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[2.5rem]">
            The whole idea, without a word of jargon
          </h2>
          <p className="mt-5 max-w-md leading-relaxed text-[var(--ink-2)]">
            No cryptography, no acronyms. Just what happens when a school signs a certificate and
            somebody later needs to know whether to believe it.
          </p>
        </div>

        <div>
          <figure
            className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--rule-strong)]"
            style={{ boxShadow: "var(--shadow-panel)" }}
          >
            <video
              controls
              muted
              playsInline
              preload="metadata"
              poster="/explainer-poster.jpg"
              className="aspect-video w-full bg-[var(--board)]"
            >
              <source src="/explainer.mp4" type="video/mp4" />
              Your browser cannot play this video. It explains how TrustCert checks a certificate
              against the issuing institution&rsquo;s signature.
            </video>
          </figure>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================================= */

function Institutions() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <div>
        <div className="grid items-end gap-8 border-t-[3px] border-[var(--ink)] pt-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="signage text-[var(--ink-3)]">For institutions</p>
            <h2 className="mt-4 max-w-xl text-3xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[2.5rem]">
              Issue certificates you could not forge yourself
            </h2>
            <p className="mt-5 max-w-lg leading-relaxed text-[var(--ink-2)]">
              Prove you control your domain, generate a signing key in your browser, keep it. A
              breach of our systems cannot produce one certificate in your name, because the only
              thing that could is on your machine.
            </p>
          </div>
          <Link to="/portal" className="shrink-0">
            <Button variant="panel" size="lg">
              Set up an institution
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
