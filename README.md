# Captain's Call: Cricket Career

A 3D cricket career and life simulation with AI at its core, built for the Mesa AI Hackathon (Term 3).

You start as a 19-year-old in the Western Lions dressing room in Pune. You play real T20 cricket in a 3D stadium, and between matches you deal with the people around you: a proud captain, a veteran who might be dropped, a rival your age, a young fast bowler with money problems at home, a journalist, an agent, a selector, and a polite stranger who calls late at night. Every choice changes your relationships, form, reputation and the story that follows. Do well and you move from domestic cricket to the franchise league and then to India.

All players, coaches, officials and journalists are fictional. Real nations, cities and grounds are used. Betting and match-fixing appear only as story themes: there is no real-money betting anywhere in the game.

## How to play

**Batting** (four big buttons and HIT):

- **LEFT** = off side, **RIGHT** = leg side (nothing = straight). **LOFT** hits it in the air, **DEFEND** blocks it.
- When the bowler lets go, a white marker slides along the timing bar. Press **HIT** when it is in the **green**. It says Early, Good, Perfect or Late afterwards.
- Keyboard: **A / D** (or arrows) aim, **W** loft, **S** defend, **Space** hit.

**Bowling**: pick a **TYPE** (fast, swing, yorker, bouncer, slower; or spin options for spinners), a **LINE** and a **LENGTH**, then press **BOWL**. Keyboard: A / D line, W / S length, Space bowl. **Auto-bowl** (in My Profile) lets the game bowl for you.

**Difficulty**: Easy (default: bigger timing window, slower ball, the game finds the gap and rescues a shot to the wrong side), Normal, Pro (tight timing, the shot goes exactly where you point). **Help while playing** shows a tip for each ball, gold outlines on suggested bowling, and one sentence on why a shot failed. It can be switched off.

## The career

| Screen | What it does |
| --- | --- |
| Home | 3D stadium behind the menu, your next match, your numbers and a live feed of messages and events |
| My Career / My Profile | Skills, statistics, relationships (trust, respect and what each person remembers), the 7 career stages, every result and every decision, settings |
| Play Cricket | A quick match where you bat and bowl every ball, or your next career match |
| Dressing Room | A 3D room with five teammates. Walk up to one and talk; answers depend on personality, what they want and what they remember |
| News & Media | Match reports and stories about your choices, with fan reactions |
| World Tour | Pune, Wankhede, Eden Gardens, Dubai, Lord's, The Oval, Newlands, MCG, SCG. Each unlocks as your career grows; unlocked grounds can be played as exhibitions |

**Decisions with lasting consequences** (`lib/career/events.ts`): your first day (carry the drinks?), the selection meeting (drop the veteran?), team politics on the bus, a phone call from a fixer (reject, pretend and report, or get involved, with an anti-corruption investigation either way), sledging in the middle of a match (ignore, sledge back, lose your temper, or answer with the bat), a party the night before the final, the franchise auction, a sponsorship from a betting-linked brand, the captaincy, the press conference and the India call-up. Characters remember what you did and later scenes read those memories.

**A match**: in a career match you bat at your place in the order and bowl your own overs; the other balls are simulated by the same rules engine and shown in a ticker (with "Skip to my turn"). Every ball is saved, so a refresh resumes mid-over.

## What the AI does

| Feature | Where in the code | What it does |
| --- | --- | --- |
| Adaptive rival coach | `lib/ai/coach.ts`, `/api/coach` | Before every ball you face, Claude picks the bowler, delivery and field in the opposition coach's persona, using your batting history (favourite areas, timing errors). Answers are checked against the rules and repaired or replaced if illegal. |
| AI scene writer | `lib/ai/scene.ts`, `/api/scene` | Rewrites each story scene's dialogue so every character speaks in their own personality and refers to what they remember about you. The reply is validated (only the scene's speakers, length limits, JSON) and falls back to the written lines. Anti-corruption scenes get the real ICC Anti-Corruption Code rules retrieved into the prompt. |
| AI umpire | `lib/ai/umpire.ts`, `/api/umpire` | Explains no-balls, wides, free hits, LBWs and DRS by retrieving and quoting the matching rule. |
| Rule-based fallbacks | `lib/ai/fallbackCoach.ts` and others | The game works fully without an API key or when the AI is slow. |
| RAG | `lib/ai/retrieve.ts`, `lib/data/knowledge.ts` | BM25 search over the ICC T20I playing conditions (October 2026), the 2026 Laws of Cricket, the ICC Anti-Corruption Code and the coach personas. |

**The AI never decides a result.** Runs and wickets come from the deterministic, unit-tested engine in `lib/engine`. Story consequences are fixed rules in `lib/career`. The AI chooses tactics and words.

## Real T20 rules in the engine (`lib/engine`)

- 6 legal balls an over; wides and no-balls add a run and are re-bowled; a no-ball is followed by a free hit.
- One bouncer an over (a second is a no-ball; the bowling screen disables it).
- Fielding restrictions in and after the powerplay, at most 2 fielders behind square on the leg side.
- A bowler bowls at most a fifth of the overs and never two in a row.
- LBW (never for a ball pitched outside leg) with DRS reviews; Super Over logic for ties.

## Run it locally

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY (optional)
npm run dev                  # open http://localhost:3000
npm test                     # unit tests: engine, AI fallbacks and validation, RAG, sessions, controls
npx tsx scripts/calibrate.ts # simulated T20 totals (AI v AI)
npx tsx scripts/kidsim.ts    # how hard each difficulty is for players with different timing
```

Add `?gfx=low` to the URL to force low graphics. The game also lowers graphics by itself if the frame rate drops.

## Deploy (Vercel)

The repository is connected to Vercel: every push to `main` deploys. Add `ANTHROPIC_API_KEY` under **Settings → Environment Variables** (optionally `COACH_MODEL`, default `claude-haiku-5-5`), then redeploy.

## Project structure

```
app/                 Next.js app, styles and API routes (/api/coach, /api/scene, /api/umpire, /api/story, /api/commentary)
components/career/   The career app: home, create player, profile, news, world tour, dressing room, story scenes, match, post-match
lib/career/          Career state and save system, characters, story events, progression, match sessions, teams and venues
lib/engine/          The cricket rules engine, computer players and the simple controls (pure TypeScript, tested)
lib/ai/              AI coach, scene writer, umpire, retrieval (RAG), Claude client
lib/three/           3D stadium, players and story rooms (three.js)
tests/               Unit tests (Vitest)
```
