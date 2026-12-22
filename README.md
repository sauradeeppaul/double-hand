# Double Hand (Double Sir)

Play **Double Hand (Double Sir)** free in your browser: **https://doublehand.sauradeep.com/**

A 4-player partnership trick-taking card game featuring:
- **5 + 4 + 4 split deal & Point Calling (9–13, all pass = forced 8)**, plus a post-deal **13 Clean Sweep** override (±26 points)
- **Physically Hidden Trump card (*Rang*):** the Caller sets aside 1 card face-down (playing 12 cards until revealed); any void player (including the Caller) may tap **Open Trump**
- **No sweeps before reveal:** neither team sweeps on 2 in a row while Trump stays hidden; if Trump stays hidden through Trick 12, the Caller's team automatically wins the round
- **Double Hand rule (after reveal):** the same player must win **2 tricks in a row** to sweep the unclaimed pile (13th trick sweeps remaining; rounds end early if defenders make the call unreachable)
- **Smart AI** with Team A suit balancing, Team B suit draining, live **Coach**, and **Hint** button
- **Configurable house rules:** No Pick-Up with an Ace, CCW/CW direction, AI speed, and **42** / 52 / 70 match targets

Read the full rules and strategy guide at **https://doublehand.sauradeep.com/how-to-play/**.

## Development & Tests

```bash
npm test          # Unit tests (rules, AI, asset version stamp)
npm run test:ui   # Playwright responsive layout checks (phone & desktop)
npm run test:all  # Run both suites
npm run stamp     # Stamp cache-busting ?v= version before pushing JS/CSS changes
```

Made by [Sauradeep Paul](https://sauradeep.com/).
