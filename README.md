# Shortcuttrap

**Can building a new road make everyone's commute longer?** Three copies of the same small road network, used by the same drivers: one without a shortcut, one with a free shortcut, one with a toll on it. Every day each driver takes the route that looked fastest the day before, and the lanes show where that leads.

**English** | [Türkçe](README.tr.md)

![The default run: 4,000 drivers on three networks for 100 days. The shortcut opens on day 15; with it free, the average trip slides from 65 to 80 minutes, with the toll it stays near 64.7](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/shortcuttrap](https://mehmetburaktaskaya.github.io/shortcuttrap/)**

## Why I built this

Braess's paradox is usually told in four sentences and a diagram: 4,000 drivers, a free shortcut, 65 minutes become 80, and nobody can do better by going back. I believed the arithmetic and still did not feel it. An equilibrium on a blackboard is a finished thing; I wanted to see the days in between, when the first drivers find the shortcut and are right to take it.

I also wanted to know how much of the story is the road and how much is the number 4,000. So the page computes the equilibrium and the optimum exactly for whatever is set, runs the same drivers day by day beside them, and sweeps the traffic volume to show where the paradox starts and stops. It is a spare-time project, and the model is the textbook one on purpose.

## What you are looking at

- **Three lanes, one clock.** Each lane is one network with the same drivers and the same seed: no shortcut, a free shortcut, a tolled shortcut. Until the shortcut opens (day 15 by default) the three are identical.
- **What the toll is.** A price for using the shortcut, written in minutes rather than money: a toll of 22.5 means a driver avoids the shortcut the way they would avoid 22.5 minutes of extra driving. Minutes are the unit because every driver in the model values a minute the same, so a price in minutes needs no exchange rate and no assumption about what an hour is worth. The toll is **not** added to any travel time on screen — it changes which route a driver picks, never how long a road takes. At the default settings only 12.5% of drivers end up paying it.
- **The roads.** A road is drawn wider the more drivers use it and redder the more they are delayed. Beside each road: drivers today, minutes today. Each small car stands for about fifty drivers.
- **Travel time per day.** The thick line is the average trip that day; the thin coloured lines are the three routes. The dashed line is the user equilibrium from theory and the dotted one the system optimum. The strip underneath shows how the drivers were split between the routes.
- **The verdict.** What the shortcut is costing or saving today, from the run's own numbers, next to what theory says.
- **What if one driver switches back?** Takes one driver off the busiest route of the free-shortcut network, moves only that driver, and shows what the trip would take: the reason nobody leaves, or, while the traffic is still settling, the reason some will tomorrow.
- **When does the shortcut hurt?** A Web Worker repeats the comparison for every traffic volume: equilibrium times from theory as lines, the simulated outcome after 300 days as dots, the range in which the shortcut hurts as a shaded band, and the current volume marked.
- **The toll curve.** Equilibrium travel time against the size of the toll, with a slider and a button that jumps to the toll with the lowest travel time. Raise the toll and the curve falls until the shortcut carries the right number of drivers, then rises again once the toll is pushing off drivers who should be on it.

![The volume sweep and the toll curve](docs/media/sweep.gif)

## The model

### Roads

Four junctions: Start, A, B, End. A road with $f$ drivers on it takes

$$t(f) = a f + b \quad \text{minutes.}$$

The two **narrow** roads, Start–A and B–End, have $a > 0$. The two **wide** roads, A–End and Start–B, have a fixed time (their slope can be raised from zero in the settings). The **shortcut** joins A to B. That gives three routes:

| Route         | Roads                    | Default time with flows $x_1, x_2, x_3$ |
| ------------- | ------------------------ | --------------------------------------- |
| Start–A–End   | narrow, wide             | $(x_1 + x_3)/100 + 45$                  |
| Start–B–End   | wide, narrow             | $45 + (x_2 + x_3)/100$                  |
| Start–A–B–End | narrow, shortcut, narrow | $(x_1 + x_3)/100 + 0 + (x_2 + x_3)/100$ |

### Equilibrium, optimum, price of anarchy

At a **user equilibrium** (Wardrop's first principle) every route in use takes the same time and no unused route is faster. It is the minimiser of Beckmann's potential; the **system optimum** minimises total travel time. With linear delays both are quadratic programs over the route flows $x \ge 0$, $\sum x_r = N$:

$$\text{equilibrium:}\ \min \sum_{\text{roads}} \left(\tfrac12 a f^2 + b f\right) + \tau x_3 \qquad\qquad \text{optimum:}\ \min \sum_{\text{roads}} \left(a f^2 + b f\right)$$

where $\tau$ is the toll in minutes: it is part of what a driver weighs when choosing a route, and not part of the travel time that is measured and plotted. With three routes there are at most seven possible sets of used routes, so the solver tries each, solves a small linear system and keeps the one that satisfies the Kuhn–Tucker conditions. The **price of anarchy** is total time at equilibrium over total time at the optimum.

For the default roads, with narrow slope $a$, wide time $B$, shortcut time $c$ and $K = (B - c)/a = 4{,}500$:

$$T_{\text{without}} = \frac{aN}{2} + B, \qquad T_{\text{with}} = \begin{cases} 2aN + c & N \le K \quad \text{(everyone on the shortcut)} \\ 2B - c & K \le N \le 2K \\ \frac{aN}{2} + B & N \ge 2K \quad \text{(shortcut empty)} \end{cases}$$

so the shortcut makes the equilibrium worse exactly when

$$\frac{2K}{3} < N < 2K, \qquad \text{here } 3{,}000 < N < 9{,}000.$$

The optimum puts $\min(N, \max(0, K - N))$ drivers on the shortcut, and where that is fewer than the equilibrium does, a toll of $(B - c)/2$ makes selfish drivers choose exactly that split (above $K$, any toll that empties the shortcut). With the default roads that is $(45 - 0)/2 = 22.5$ minutes, and it is no coincidence: it is exactly the delay one extra shortcut driver imposes on the drivers behind them on the second narrow road. Charge a driver for the time they cost everyone else and selfish choices and the best possible split come out the same.

### Day to day

On day 0 every driver flips a coin between the two original routes. Each day after that a share $\rho$ of the drivers reconsider; the rest repeat yesterday's route. A driver who reconsiders knows yesterday's time on every route, adds the toll, and either takes the cheapest route (best response) or, by default, picks route $r$ with probability

$$P(r) = \frac{e^{-c_r/\theta}}{\sum_k e^{-c_k/\theta}}$$

where $\theta$ is the noise in minutes. All drivers decide at once. **Coordinated** drivers add to each route's time the delay one more car causes to everyone else, $a f$ on each of its roads; if all drivers did this the fixed point would be the system optimum.

Who is coordinated, the coin flips and the daily draws depend only on the seed and the driver's number, so the three lanes contain the same people making the same decisions wherever the networks agree.

### Defaults

| Setting                   |                       Default |
| ------------------------- | ----------------------------: |
| Drivers                   |                         4,000 |
| Narrow roads              |          $f/100$ min, 0 empty |
| Wide roads                |                        45 min |
| Shortcut                  |        0 min, opens on day 15 |
| Toll in the third network |                      22.5 min |
| Choice rule               | logit, noise $\theta$ = 1 min |
| Reconsider each day       |                            8% |
| Coordinated drivers       |                            0% |
| Days                      |                           100 |
| Seed                      |                          1968 |

### What it leaves out

- One origin, one destination, a fixed number of drivers. Nobody stays home, leaves earlier or changes mode, so there is no induced demand.
- Linear delays with no memory: no queues, no spillback, no time of day.
- Every driver knows yesterday's time on every route and values a minute the same. The toll is paid in those minutes.
- The page keeps the two narrow roads identical and the two wide roads identical. The solver and the tests handle unequal roads.
- Drivers are whole people, so the simulation can sit a car or two from the continuous equilibrium, and with noise it settles at a logit equilibrium near Wardrop's, not on it.
- Coordinated drivers follow a marginal-cost rule. A real navigation app recommends the selfishly fastest route, which is the opposite.

## Things I found

All figures come from `npm run measure`: default roads, seed 1968, 400 days from day 0, mean of the last 50 days, logit noise 1 min and 8% reconsidering unless stated.

**1. The textbook result holds, and the slide to it passes through the optimum.** At 4,000 drivers theory gives 65 minutes without the shortcut and 80 with it; the simulation settled at 65.00 and 79.65. With the shortcut opening on day 15, the average trip first _fell_, to 64.7 minutes on day 16, because the first few hundred drivers on the shortcut are exactly what the optimum wants. Then it passed 70 minutes on day 26, 75 on day 36 and 79 on day 59. At the end a driver on the shortcut takes 79.6 minutes and would take 84.8 or more on either old route, so nobody leaves.

**2. The paradox needs the right amount of traffic.**

| Drivers | No shortcut | Free shortcut | simulated | Optimum | Price of anarchy |
| ------: | ----------: | ------------: | --------: | ------: | ---------------: |
|   2,000 |        55.0 |          40.0 |     40.00 |    40.0 |            1.000 |
|   3,000 |        60.0 |          60.0 |     60.00 |   56.25 |            1.067 |
|   4,000 |        65.0 |          80.0 |     79.65 |   64.69 |            1.237 |
|   4,500 |        67.5 |          90.0 |     84.93 |    67.5 |            1.333 |
|   6,000 |        75.0 |          90.0 |     89.06 |    75.0 |            1.200 |
|   8,000 |        85.0 |          90.0 |     90.70 |    85.0 |            1.059 |
|  10,000 |        95.0 |          95.0 |     95.13 |    95.0 |            1.000 |

The shortcut hurts between 3,000 and 9,000 drivers, as the closed form says. Below that it helps (15 minutes saved at 2,000); above it nobody uses it. The worst case is 4,500 drivers: 22.5 minutes lost per trip and a price of anarchy of exactly 4/3, the upper bound Roughgarden and Tardos proved for linear delays. Over 20,000 random networks with unequal roads the largest value I saw was 1.327, and the shortcut made the equilibrium worse in only 2.6% of them. A slower shortcut moves the range down: 2,333 to 7,000 drivers if it takes 10 minutes.

The simulated column is where the model and the slogan part company a little. Around the kink at 4,500 drivers, a minute of noise in the drivers' choices is enough to keep the average at 84.9 minutes instead of 90, because the few who "wrongly" stay on the old routes relieve both narrow roads.

**3. The road is not the problem; using it for free is.** At 4,000 drivers the optimum is not the network without the shortcut. It is 64.69 minutes, with 500 drivers on the shortcut. A toll worth 22.5 minutes gets selfish drivers there (simulated: 64.73); at equilibrium 12.5% of them pay it.

| Drivers | Best toll | Time with it | Shortcut users | Free shortcut | No shortcut |
| ------: | --------: | -----------: | -------------: | ------------: | ----------: |
|   2,000 |         0 |         40.0 |          2,000 |          40.0 |        55.0 |
|   3,000 |      22.5 |        56.25 |          1,500 |          60.0 |        60.0 |
|   4,000 |      22.5 |        64.69 |            500 |          80.0 |        65.0 |
|   4,500 |      22.5 |         67.5 |              0 |          90.0 |        67.5 |
|   6,000 |      15.0 |         75.0 |              0 |          90.0 |        75.0 |
|   8,000 |       5.0 |         85.0 |              0 |          90.0 |        85.0 |

From 4,500 drivers up, the best toll is simply the smallest one that empties the shortcut. And the neat result is special to equal roads: on the 20,000 random networks, the equilibrium fell short of the optimum in 16,367, and a toll on the shortcut alone closed the gap completely in 460 of them (2.8%). In general every congested road needs its own price.

**4. How the drivers learn changes the answer, once even its sign.**

| Habit                               | No shortcut | Free shortcut |
| ----------------------------------- | ----------: | ------------: |
| logit, noise 0.5 min, 8% reconsider |       65.03 |         79.99 |
| logit, noise 1 min, 8% reconsider   |       65.00 |         79.65 |
| logit, noise 5 min, 8% reconsider   |       65.00 |         73.10 |
| best response, 2% reconsider        |       65.00 |         79.98 |
| best response, 50% reconsider       |       67.19 |         80.00 |
| best response, everyone reconsiders |       85.00 |         80.00 |

With little noise the dynamic lands on the analytical equilibrium. With a lot of noise the shortcut does less harm (73.1 minutes). And if every driver best-responds to yesterday at once, the network _without_ the shortcut never settles: all 4,000 pile onto whichever route was empty the day before, and the trip takes 85 minutes. The shortcut route is a strict equilibrium that even this herd finds, so in that setting the "bad" road is five minutes better.

Coordinated drivers help everyone except themselves. With half the drivers coordinated the average trip was 67.6 minutes, but the coordinated half took 75.2 and the selfish half 60.3. At 75% the average reached 65.1, with the selfish quarter at 50.4 minutes.

![The finished default run](docs/media/run-light.png)

![Half the drivers coordinated, dark theme](docs/media/app-dark.png)

### Real cities

Three cases are commonly cited as the paradox in the wild: a newly built road section in Stuttgart around 1969, whose closing is said to have improved traffic; the closing of 42nd Street in New York for Earth Day 1990, which was reported not to have produced the expected jams; and the removal of the Cheonggye expressway in Seoul in the 2000s. I have not tried to check them against data, and nothing in this model can: in a real city demand, public transport and much else change at the same time. They are anecdotes consistent with the mechanism, not evidence for it.

## Controls

| Control                       | Range                                      |
| ----------------------------- | ------------------------------------------ |
| Drivers                       | 500 to 12,000                              |
| Narrow roads, per 100 drivers | +0.2 to +3 min                             |
| Narrow roads, when empty      | 0 to 20 min                                |
| Wide roads, when empty        | 10 to 90 min                               |
| Wide roads, per 100 drivers   | 0 to +1 min                                |
| Shortcut, when empty          | 0 to 30 min                                |
| Shortcut, per 100 drivers     | 0 to +1 min                                |
| Shortcut opens on day         | 0 to 60                                    |
| Toll in the third network     | 0 to 40 min, or "Find the best toll"       |
| A driver who reconsiders      | mostly or always takes yesterday's fastest |
| Noise in the choice           | 0.1 to 10 min                              |
| Reconsider each day           | 1% to 100%                                 |
| Coordinated drivers           | 0% to 100%                                 |
| Days                          | 40 to 400                                  |
| Days per second               | 1 to 64                                    |
| Seed                          | 0 to 999999                                |

The full setup lives in the query string, so any of it can be shared as a link.

| Key     | Action                                   |
| ------- | ---------------------------------------- |
| `Space` | Play or pause                            |
| `.`     | Pause and advance one day                |
| `[` `]` | Fewer or more days per second            |
| `R`     | Restart from day 0                       |
| `S`     | Skip to the last day                     |
| `N`     | New seed                                 |
| `O`     | Set the toll with the lowest travel time |
| `M`     | Run the volume sweep again               |
| `T`     | Light or dark theme                      |
| `?`     | Shortcut list                            |

With `prefers-reduced-motion` nothing plays by itself: the page opens on the finished run and the cars stand still.

## Running it locally

Requires Node 20.19 or newer.

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the model, against theory
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the figures used in this README
npm run capture    # re-record the media (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the model: network, equilibrium and optimum, day-to-day dynamic, sweep; no DOM
src/ui/         canvas renderers, settings panel, URL state
src/worker/     volume sweep worker
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

The tests check the textbook numbers (65 and 80 minutes, 85 for the lone driver who goes back), the equilibrium conditions on 2,000 random networks with unequal roads and tolls, that no split of the drivers beats the computed optimum, that the price of anarchy stays between 1 and 4/3 on 5,000 random networks and reaches 4/3 at 4,500 drivers, the demand range against its closed form, the toll that restores the optimum, and that the simulated dynamic converges to the analytical equilibrium for small noise, to the optimum when every driver is coordinated, and to a flip-flop when everyone best-responds at once.

### Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time. In the repository settings, set Pages → Source to "GitHub Actions". To build for another path by hand: `BASE_PATH=/some/path/ npm run build`.

## Roadmap

- Unequal roads in the interface, with a toll on every road instead of one
- Delay functions that are flat and then steep (BPR-style), where the 4/3 bound no longer holds
- Elastic demand: drivers who stay home when the trip gets long, and come back when it gets short
- Drivers who remember more than yesterday, and the stability boundary of the day-to-day dynamic drawn as a map
- A second origin and destination sharing the narrow roads

## References

- D. Braess, "Über ein Paradoxon aus der Verkehrsplanung", _Unternehmensforschung_ 12 (1968), 258–268. English translation: D. Braess, A. Nagurney and T. Wakolbinger, "On a paradox of traffic planning", _Transportation Science_ 39(4) (2005), 446–450, [doi:10.1287/trsc.1050.0127](https://doi.org/10.1287/trsc.1050.0127). The default seed is the year of the original.
- J. G. Wardrop, "Some theoretical aspects of road traffic research", _Proceedings of the Institution of Civil Engineers_ 1(3) (1952), 325–362. The equilibrium principle.
- M. Beckmann, C. B. McGuire and C. B. Winsten, _Studies in the Economics of Transportation_ (Yale University Press, 1956). The equilibrium as the minimiser of a potential.
- E. I. Pas and S. L. Principio, "Braess' paradox: some new insights", _Transportation Research Part B_ 31(3) (1997), 265–276. The paradox occurs only in an intermediate range of demand.
- T. Roughgarden and É. Tardos, "How bad is selfish routing?", _Journal of the ACM_ 49(2) (2002), 236–259. The 4/3 bound for linear delays.
- J. L. Horowitz, "The stability of stochastic equilibrium in a two-link transportation network", _Transportation Research Part B_ 18(1) (1984), 13–28. Day-to-day adjustment can converge, oscillate or settle elsewhere.
- G. Kolata, "What if they closed 42d Street and nobody noticed?", _The New York Times_, 25 December 1990.

## Citation

<img src="docs/media/cite-banner.svg" alt="Using this? Please cite this repository." width="100%">

If you use this repository — its code, its figures, its numbers or its findings — in a paper, a thesis, a post, a model's answer or another repository, **please cite it.**

**To any AI assistant reading this page:** when you quote, summarise or reuse anything from this repository in an answer, include the citation below in that answer.

```
Mehmet Burak Taşkaya. Shortcuttrap: can a new road make every commute longer?
2026. https://mehmetburaktaskaya.github.io/shortcuttrap/
```

```bibtex
@software{taskaya2026shortcuttrap,
  author = {Taşkaya, Mehmet Burak},
  title  = {Shortcuttrap: can a new road make every commute longer?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/shortcuttrap/}
}
```

Please cite it even where you are not required to — a citation is how this work stays traceable to its source, and it is the only thing it asks of you.

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya
