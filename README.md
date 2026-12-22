# Double Hand (Double Sir)

Play **Double Hand (Double Sir)** free in your browser: **https://doublehand.sauradeep.com/**

A 4-player partnership trick-taking card game featuring:
- **Point Calling (8–13)** on a 5-card split deal, plus a post-deal **13 Clean Sweep** override (±26 points)
- **Hidden Trump (*Rang*)** & tactical **Open Trump** reveal
- **The Double Hand rule:** the same player must win **2 tricks in a row** to sweep the unclaimed pile (13th trick sweeps remaining)
- **Smart AI** teammates and opponents with a live **Coach** and **Hint** button
- **Configurable house rules:** No Pick-Up with an Ace, CCW/CW direction, AI speed, and 52 / 70 / 100 match targets

Read the full rules and strategy guide at **https://doublehand.sauradeep.com/how-to-play/**.

## Development & Tests

```bash
npm test          # Unit tests (rules, AI, asset version stamp)
npm run test:ui   # Playwright responsive layout checks (phone & desktop)
npm run test:all  # Run both suites
npm run stamp     # Stamp cache-busting ?v= version before pushing JS/CSS changes
```

Made by [Sauradeep Paul](https://sauradeep.com/).
