# Captain's Call: World Cup Story Mode

A 3D mobile cricket game with AI at its core, built for the Mesa AI Hackathon (Term 3).

You captain India through a T20 World Cup in a floodlit 3D stadium. On the field, every run and wicket comes from your skill under the real ICC rules. Off it, the dressing-room drama, the sledging and a match-fixing storyline change how the story ends.

All players, coaches and journalists are fictional. The game has no betting mechanic.

## How to play

1. Aim the shot on the **field pad** (bottom left). It is drawn the way the TV camera sees the ground: **up is straight**, the **off side is on the left**.
2. Tap **TAP TO FACE**. The bowler runs in.
3. As the ball reaches the bat, tap **GROUND** (along the ground) or **LOFT** (in the air). Do nothing to leave the ball.
4. Timing decides the result: faster bowlers give you less time, and a slower ball arrives later than it looks.

On desktop, the arrow keys aim, **Space** plays a ground shot and **Enter** plays a loft.

## What the AI does

| Feature | Where in the code | What it does |
| --- | --- | --- |
| Adaptive rival coach | `lib/ai/coach.ts` | Before every ball, Claude picks the bowler, delivery and field in the coach's persona, using your play history. Every answer is checked against the real rules and repaired or replaced if it is illegal. |
| Rule-based coach (fallback) | `lib/ai/fallbackCoach.ts` | Used when there is no API key or the AI is slow. It still reads your habits: if you're late against pace, it brings on the quick and bowls yorkers. |
| AI umpire | `lib/ai/umpire.ts` | Explains no-balls, wides, free hits, LBWs and DRS by retrieving and quoting the matching rule. |
| AI storyteller | `lib/ai/story.ts` | Rewrites each Crossroads card in the characters' voices and refers back to your earlier choices. The effects of each choice are fixed rules. |
| Commentary | `lib/ai/story.ts` | One line of TV-style commentary on big moments. |
| RAG | `lib/ai/retrieve.ts`, `lib/data/knowledge.ts` | A BM25 search over the knowledge base: ICC T20I playing conditions (October 2026), the 2026 Laws of Cricket, the ICC Anti-Corruption Code and the coach personas. The coach and umpire receive the retrieved rules in their prompts. |

**The AI never decides a result.** Runs and wickets come from the cricket engine in `lib/engine`, which is deterministic and unit-tested. The AI chooses tactics and words only.

## Real T20 rules in the engine (`lib/engine`)

- 6 legal balls per over. Wides and no-balls add a run and are bowled again, and a no-ball is followed by a free hit.
- One bouncer per over. A second bouncer is a no-ball.
- Fielding restrictions: at most 2 fielders outside the circle in the powerplay and 5 after it, and 4 after a slow over-rate. No more than 2 fielders behind square on the leg side. An illegal field is a no-ball.
- Each bowler bowls a maximum of 4 overs, and nobody bowls two overs in a row.
- LBW with DRS ball-tracking (a ball pitched outside leg is never out), a 60-second stop clock between overs, and a Super Over for a tie.

## Run it locally

```bash
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY (optional)
npm run dev                  # open http://localhost:3000
npm test                     # 30 unit tests: engine, AI fallbacks, RAG, story
```

Without an API key the game still works fully, using the rule-based coach and umpire.

## Deploy to Vercel (for the Go-live milestone)

1. Create a new **empty** repository on GitHub (no README).
2. In this folder, run:
   ```bash
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. Go to vercel.com, choose **Add New → Project**, and import the repository. Vercel detects Next.js automatically.
4. Under **Environment Variables**, add `ANTHROPIC_API_KEY` (from console.anthropic.com). You can also add `COACH_MODEL`; the default is `claude-haiku-5-5`.
5. Click **Deploy**. Open the link on your phone. Landscape works best, like other cricket games.

## Project structure

```
app/                 Next.js app and the API routes (/api/coach, /api/umpire, /api/story, /api/commentary)
components/          Game flow, story cards, match screen, 3D stadium and controls
lib/engine/          The cricket rules engine (pure TypeScript, tested)
lib/ai/              AI coach, umpire, storyteller, retrieval (RAG), Claude client
lib/data/            Teams, story cards and endings, knowledge base
lib/three/           3D world: stadium, players, animation (three.js)
tests/               Unit tests (Vitest)
```
