# Vitalis health report

**8 December 2026.** Audit of the repository and the deployed site. Nothing in
this report is inferred from memory; every claim was re-checked today against
the code on disk, the live `main`, or the vendor's own documentation.

One caveat on method, stated up front: this workspace has no network, so I
cannot sign into the site, click through it as a student, or query the
production database. Everything below is from the source, the test suite and
the deploy status. The three findings that need a live check are marked as
such.

---

## Verdict

The site is up and the deploy is green. Four full-length exams are open and
sound. The two problems worth your attention are not in the exam content,
which has had the most scrutiny by far — they are **a paid plan that promises
more than it delivers**, and **no way to find out when a key or a service
stops working**.

---

## 1. The Complete plan advertises five exams and four exist

This is the most serious finding, because it is a claim made to people who
have paid.

The plan copy says *"All five full-length practice exams, timed and scored
like the real thing."* The exams page says *"five full-lengths."* Four are
built and open. Full-Length 5 has nine CARS passages written, no questions,
and three sections not started — work stopped on 24 November when the weekly
usage limit hit.

A test named *"the plans advertise the access they actually grant"* passes
and has always passed. It compares each plan's wording to its own capability
number — `fullLengths: 5` against the phrase "five full-length." **One promise
checked against another promise.** Nothing compared either to how many forms
exist.

I have added a check that compares the advertised count to the forms actually
open. It fails right now, by design, and names the two ways to clear it:
finish the fifth form, or change what the plan claims until it is ready.

**This one is your call, not mine.** Changing what a paid tier publicly
promises is a business decision with revenue attached, and both options are
honest. Finishing FL5 needs roughly one clear usage window.

## 2. Nothing tells you when a key expires — which is what you asked about

You asked me to fix an expiring key. I could not tell which one from here, and
the audit turned up the more useful answer: **whichever key it is, the site
will not tell you it broke.**

The code handles a *missing* key well. `stripeConfigured()` and
`emailConfigured()` check for one, and checkout returns a clear 503 saying so.
But an *expired* key is present, so those checks pass and the failure happens
later, at the API call:

- **`ANTHROPIC_API_KEY`** is used by nine routes — AI chat, flashcard
  generation, practice question generation, answer explanations, and the whole
  clinical-case feature. An expired key gives each one a generic
  `500 { error: "Failed to explain" }`. The real cause goes to `console.error`
  and nowhere a person will look.
- **`STRIPE_SECRET_KEY`** expiring is worse: checkout returns `502` with
  Stripe's own error text passed through to the browser. A student sees a raw
  provider message, and you see nothing.
- **`POSTGRES_URL`** rotating would take out 17 files' worth of
  functionality — study plans, lessons, highlights, flashcards, saved
  conversations, and every exam attempt and score.

There is no `/api/health` endpoint and no alerting. The first you would learn
of any of this is a student email.

**Recommended:** a health endpoint that makes one cheap authenticated call to
each service and reports which are reachable, plus a distinct error when a
provider returns 401 so an expired key reads differently from a bug. I have
not built it — say the word and it is a short job.

When you do rotate whichever key it is: it goes from the provider's dashboard
straight into Vercel's environment variables. Not into this chat, not into a
file, not into a commit. If a secret key ever does land in any of those, roll
it immediately rather than deleting the message.

## 3. Transactional email is probably silently off — needs a live check

`RESEND_API_KEY` has never been added to Vercel as far as I know, and I cannot
verify that from here. If it is still unset, `sendEmail` returns `false` and
every welcome, purchase-confirmation and renewal email is dropped. This is
deliberate — *"an email that fails must never break the thing that triggered
it"* — and the comment is right about that. But a dropped send is not logged
or counted anywhere, so the failure mode is total silence.

**Check in Vercel whether `RESEND_API_KEY` is set.** If it isn't, nobody who
has paid you has received a receipt.

---

## What is healthy

Verified today, not recalled:

| Check | Result |
|---|---|
| Deploy status of `main` | success |
| Local `HEAD` vs remote `main` | identical (`ecd81b2`) |
| Exams open to students | 4 forms, **920 questions** |
| Catalogue consistency | every ready form wired to its content; FL5 correctly not ready and not wired |
| Question screen | no defects |
| Quoted phrases found in their passage | 371 / 371 |
| Arithmetic verifiers | 12 scripts, all pass |
| Passages below the word floor | none, anywhere |
| Test suite | 80 pass, 1 fail — the deliberate one in finding 1 |

**The model string is fine, and I checked rather than assumed.** All nine AI
routes call `claude-sonnet-4-6`. It is not in the current list of model IDs,
which was worth running down — but the deprecation page lists it as **Active**,
with retirement *not sooner than 17 February 2027*. No action needed now; it
is a dated horizon to plan for, not a problem.

---

## What I fixed while auditing

The test runner was hiding most of itself.

`./scripts/run-tests.sh` with no arguments copied no test files and reported
**"0 tests, 0 fail"** — a clean exit having run nothing. With arguments it ran
only what it was handed, which is why every report in this project came from
the three exam files while the other eight went unmentioned. Five of eleven
files could not even load, and the runner reported that identically to a real
assertion failure.

Four of the five were the harness, not the tests:

- its import rewrite handled only double-quoted specifiers, so three files
  written with single quotes never got their file extensions
- it never copied `app/` or `tests/fixtures/`, which four files import
- it could not resolve the `@/lib` tsconfig alias, a directory import such as
  `lib/lesson-reviews/`, or a JSON import needing an import attribute
- it did not provide `public/`, so a test checking that each lesson's diagram
  exists on disk failed against an empty tree. All 189 diagrams are present —
  that one looked like a content defect and was not

**Runnable coverage went from 42 tests to 80.** The four that still cannot run
here need `pglite` or the Anthropic SDK, which cannot be installed without a
network; they are now held back by name with the reason, so a red suite means
something is actually wrong rather than something is permanently absent.

That last point is the lesson worth keeping. A suite that is always red for
reasons nobody can fix teaches everyone to read past failures, and that is how
a real one gets ignored.

---

## Still outstanding from earlier

- **Full-Length 5** — nine CARS passages, no questions, three sections unstarted
- **Video gallery** — you asked for a YouTube gallery for students; no route
  exists and no work has started
- **Practice bank count** — the bank lives in Postgres, so the 2,500-question
  target cannot be verified from here; needs a live query
- **Live-mode Stripe payment methods** — Apple Pay, Google Pay, Cash App and
  Link were never re-enabled
- **Live test-card check** — never confirmed by you on the production domain
- **Four test files** — the database and AI-route tests only ever execute in
  Vercel's build, so that logic is unexercised locally
