import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import Nori from "@/components/Nori";
import { capabilitiesFor } from "@/lib/billing";
import { portalDb } from "@/lib/portal-db";
import "./arcade.css";

export const metadata: Metadata = {
  title: "Arcade · Vitalis",
  description: "MCAT questions, played rather than revised.",
};

/**
 * The arcade hub.
 *
 * Deliberately a plain server page: it is the one screen here with no game
 * loop, so it should render instantly and cost nothing.
 */
export default async function ArcadePage() {
  // Checked on the server, so the hub never renders for an account that cannot
  // play. The games and the question endpoint check again for themselves: a
  // page that merely hides its links is not private.
  const session = await auth();
  const email = session?.user?.email ?? null;
  const capabilities = await capabilitiesFor(await portalDb(), email);
  if (!capabilities.quickfire) {
    return (
      <main className="ar-stage">
        <div className="ar-shell ar-center">
          <Link href="/" className="ar-exit" aria-label="Leave the arcade">&#10005;</Link>
          <Nori className="ar-nori" />
          <p className="ar-eyebrow">VITALIS ARCADE</p>
          <h1 className="ar-title">Premium only</h1>
          <p className="ar-sub">
            Crossing, Nori&rsquo;s Day and Quickfire come with Premium &mdash; real MCAT questions,
            played rather than revised.
          </p>
          <div className="ar-actions">
            {email
              ? <Link className="ar-play" href="/plans">Get Premium</Link>
              : <Link className="ar-play" href="/sign-in?next=%2Farcade">Sign in</Link>}
            <Link className="ar-ghost" href="/practice">Practice questions instead</Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="ar-stage">
      <div className="ar-shell ar-center">
        <Link href="/" className="ar-exit" aria-label="Leave the arcade">&#10005;</Link>
        <Nori className="ar-nori" />
        <p className="ar-eyebrow">VITALIS ARCADE</p>
        <h1 className="ar-title">Three ways to play</h1>
        <p className="ar-sub">Real questions from the bank. Same explanations, no revision face.</p>

        <nav className="ar-games">
          <Link href="/arcade/crossing">
            <em>Endless · high scores</em>
            <strong>Crossing</strong>
            <span>Hop the lanes and dodge the traffic. Every few rows a question blocks the way —
              get it right to carry on. Three mistakes and the run is over, whether the mistake was
              a lorry or a distractor.</span>
          </Link>
          <Link href="/arcade/nori">
            <em>Endless · high scores</em>
            <strong>Nori&rsquo;s Day</strong>
            <span>Keep Nori fed, rested and focused while his needs run down. Answering questions is
              the only way to earn what looks after him, and better answers unlock better food.</span>
          </Link>
          <Link href="/quickfire">
            <em>Timed round</em>
            <strong>Quickfire</strong>
            <span>Seven, fifteen or thirty questions against a 25-second clock, with a combo for a
              run of correct answers. The straight one.</span>
          </Link>
        </nav>

        <p className="ar-note">Included with Premium. Scores are kept on this device.</p>
      </div>
    </main>
  );
}
