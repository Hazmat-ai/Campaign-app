# campaignOS — AI Campaign Generator

> Turn a campaign idea into a full marketing strategy in seconds.

---

## What It Does

campaignOS is an AI-powered marketing campaign generator. Users input a campaign idea and target audience, and the app returns a complete, structured campaign plan — including messaging, customer journey, channel strategy, KPIs, and optimization suggestions.

---

## User Flow

```
Home → Input → AI Processing → Campaign Output → Refine / Save → Library → Reuse
```

1. **Home** — Entry point with CTA to start a campaign
2. **Input** — User fills in campaign idea, target audience, optional goal + campaign type
3. **Processing** — AI generates the campaign with animated status messages
4. **Output** — Full campaign plan displayed in tabbed sections
5. **Refinement** — User can edit inputs and regenerate
6. **Library** — All saved campaigns stored locally, accessible anytime

---

## Campaign Output Structure

Each generated campaign includes:

| Section | Contents |
|---|---|
| **Objective** | Clear, specific campaign goal |
| **Audience Insight** | Psychographic + behavioral breakdown |
| **Messaging** | Headline, tagline, core message, tone of voice |
| **Customer Journey** | Awareness → Consideration → Conversion tactics |
| **Channel Strategy** | Channels with specific tactics + priority level |
| **KPIs** | Metrics, targets, and timeframes |
| **Optimizations** | 4 actionable improvement suggestions |
| **Budget** | Recommended range + allocation split |

---

## Campaign Types

Users can select a campaign type to focus the AI output:

- ✦ General
- 🚀 Product Launch
- 🌸 Seasonal Campaign
- 📣 Brand Awareness
- ⚡ Conversion Drive

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React (JSX) |
| AI | Anthropic Claude API (`claude-sonnet-4-20250514`) |
| Storage | Browser `localStorage` (up to 10 campaigns) |
| Fonts | Playfair Display, Syne, DM Mono (Google Fonts) |
| Styling | Inline styles with CSS variables |
| State | React `useState` / `useEffect` / `useRef` |

---

## File Structure

```
campaign-generator.jsx   ← Single-file React app (all components inline)
README.md                ← This file
agent-context.md         ← AI agent system context
```

---

## Key Components

| Component | Role |
|---|---|
| `App` | Root — manages global state + screen routing |
| `HomeScreen` | Landing page with hero section |
| `InputScreen` | Campaign brief form |
| `ProcessingScreen` | Loading state with animated messages |
| `OutputScreen` | Tabbed campaign output (Strategy / Journey / Channels / KPIs) |
| `LibraryScreen` | Saved campaigns list |
| `Card` | Reusable content card |

---

## AI Prompt Design

The app sends a structured prompt to Claude that:
- Accepts: campaign idea, target audience, goal, campaign type
- Returns: strict JSON with all campaign fields
- Uses: `claude-sonnet-4-20250514` at `max_tokens: 1000`
- Handles: JSON parsing errors with fallback to input screen

---

## Design System

```css
--bg:       #0a0a0f   /* Deep navy background */
--surface:  #12121a   /* Card surfaces */
--accent:   #c8f135   /* Acid green — primary actions */
--accent2:  #7b61ff   /* Purple — secondary highlights */
--text:     #f0f0f8   /* Primary text */
--muted:    #6b6b80   /* Secondary text */
```

**Typography:**
- Display: `Playfair Display` (serif, italic for hero moments)
- UI: `Syne` (geometric sans, labels + buttons)
- Data: `DM Mono` (monospace, metadata + codes)

---

## Features

- [x] Campaign type selector
- [x] AI generation with animated processing state
- [x] Tabbed output (Strategy / Journey / Channels / KPIs)
- [x] Copy full campaign to clipboard
- [x] Edit & regenerate from existing inputs
- [x] Auto-save to local library (up to 10 campaigns)
- [x] Reopen any saved campaign from library

---

## Purpose

Built as a practical tool for marketers, students, and founders who need to move fast from idea to strategy. Designed to be iterable — not a one-time generator, but a repeatable workflow tool.
