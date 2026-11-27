# Game Design Document: Devolution

> **Superseded (2026-11-26):** the game is now the studio tycoon in `docs/game-design-v3.md` (spec revision 3, ADR-9). This file describes the Release 1 clicker loop and is kept for history.

**Working Title:** _Devolution_
**Genre:** Incremental / Idle Management

## 1. High-Level Concept

**Devolution** is an incremental management game that blends classic idle clicker mechanics with active risk-reward resource allocation. Unlike pure idle games where numbers only go up, introducing **payroll upkeep** and a **dual-revenue model** turns Lines of Code (LoC) into a strategic currency that players must balance between safe cash flow and risky exponential scaling.

---

## 2. Core Gameplay Loop & Mechanics

- **The Clicker (Lines of Code):** Clicking the monitor types out code. Early game relies on manual clicks; mid-to-late game turns clicks into "critting" (e.g., _Flow State_ or _Caffeine Rush_ buffs) that boost active coding speed.
- **Dual-Revenue System:**
  - **Client Contracts (Safe / Linear):** Low LoC cost, guaranteed flat payout upon completion. Essential in the early game to pay employee wages and avoid bankruptcy.
  - **In-House Apps (High Risk / Exponential):** High LoC cost to launch. Upon release, an RNG roll (influenced by app features, QA testers, and marketing upgrades) determines the outcome:
    - **Flop:** Tiny trickle of ad revenue.
    - **Success:** Solid, reliable passive income.
    - **Viral:** Massive passive income until market saturation slowly decays it.
- **Payroll & Morale (The Twist):** Employees generate LoC per second (`LoC/s`), but they deduct **wages per second** from your cash balance. If your cash hits `$0`, employees enter **"Quiet Quitting" mode**—dropping LoC output by **75%–90%** until you grind out a contract manually to cover payroll.

---

## 3. The 10 Tiers of Employees & Infrastructure

| Tier   | Building / Employee        | Role & Flavor                                                                             | Gameplay Mechanic                                                                             |
| :----- | :------------------------- | :---------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **1**  | **Unpaid Intern**          | Runs on coffee and exposure. Writes spaghetti code that somehow compiles.                 | Very low LoC/s, **$0 wage** (immune to the bankruptcy penalty, acting as your safety net).    |
| **2**  | **Junior Developer**       | Fresh out of a bootcamp. Copies from forums and breaks production occasionally.           | Low LoC/s, low wage. Cheap early-game scaling.                                                |
| **3**  | **Outsourced Dev Farm**    | A massive room of contractors working across different time zones.                        | Moderate LoC/s. High headcount per purchase, steady wage drain.                               |
| **4**  | **Senior 10x Engineer**    | Refuses to use a mouse, drinks obscure tea, rewrites the whole codebase over the weekend. | High LoC/s, high wage. Boosts the efficiency of Junior Devs in the same tier.                 |
| **5**  | **Agile Scrum Team**       | A cross-functional squad complete with a Scrum Master and endless sticky notes.           | Unlocks the ability to run **multiple client contracts simultaneously**.                      |
| **6**  | **AI Coding Copilot**      | Autocompletes entire modules before you finish typing the function name.                  | High LoC/s with **zero wage**—instead, it adds a flat "API Token Fee" to each app you launch. |
| **7**  | **Autonomous Agent Swarm** | Self-prompting AI agents arguing with each other to optimize algorithms 24/7.             | Massive LoC/s. Occasionally auto-completes small contracts without player input.              |
| **8**  | **Quantum Server Farm**    | A sub-zero facility brute-forcing code solutions across parallel realities.               | Huge LoC/s. Reduces the failure rate of your **In-House Apps** by simulating user feedback.   |
| **9**  | **Alien Freelancer**       | Hired via an encrypted deep-space signal. Codes in a 4-dimensional programming language.  | Astronomical LoC/s. Demands payment in rare "Compute Credits" alongside cash.                 |
| **10** | **The Singularity Core**   | A sentient, self-improving Dyson Sphere writing the source code of the universe.          | Endgame tier. Generates almost infinite code and passively spawns viral apps on its own.      |
| **11** | **Mike**                   | Mike.                                                                                     | Mike will take care of everything...                                                          |

---

## 4. Key Upgrade Trees

To keep progression rewarding, upgrades are split into three distinct categories:

- **Hardware & Peripherals (Click Power):** Mechanical keyboards, ergonomic chairs, ultrawide monitors, IV espresso drips. Increases LoC per click and adds "Critical Compile" multipliers.
- **App Features & Tech Stack (Risk Mitigation):** Dark mode, push notifications, cloud sync, microtransactions, and QA automation. Purchasing these before launching an In-House App shifts the RNG odds away from _Flop_ and toward _Viral_.
- **Management & Operations (Efficiency):** CI/CD pipelines, automated payroll, pizza parties (temporarily delays the bankruptcy penalty), and "Tech Bro" hype campaigns (doubles viral app payouts).
  -- **Supervising Employees** When you purchase a new employee/building they will work at a lower efficiency. You will start unlocking room/building expansions which will allow you to move in with a new tier of employee, allowing them to work at max efficiency

---

## 5. Prestige Mechanic: "The Big Exit" (IPO / Acquisition)

Once your studio reaches a massive valuation, you can **Sell the Company** to a tech giant.

- **Reset:** Wipes current cash, LoC, and employees.
- **Reward:** Grants **Angel Investor Shares**—a permanent prestige currency that boosts base LoC generation, lowers employee wage demands, and unlocks exotic app genres (e.g., _Social Media_, _Crypto Scams_, or _AGI_).
