# agent-context.md — campaignOS AI Agent Context

## App Identity

**Name:** campaignOS  
**Type:** AI-powered marketing campaign generator  
**Purpose:** Transform a short campaign idea + target audience description into a complete, structured marketing strategy.

---

## What This App Does

campaignOS takes user inputs (campaign idea, target audience, optional goal, campaign type) and calls the Anthropic Claude API to generate a full campaign plan. The output is structured JSON rendered across tabbed UI sections.

The app is a single React file (`campaign-generator.jsx`) with all components and logic inline.

---

## Screen Architecture

| Screen | Trigger | What Happens |
|---|---|---|
| `home` | App load | Shows hero CTA |
| `input` | User clicks "Create a Campaign" | Form for campaign brief |
| `processing` | User clicks "Generate Campaign" | API call in progress, animated messages |
| `output` | API returns valid JSON | Full campaign rendered in tabs |
| `library` | User clicks "Library" in nav | List of saved campaigns from localStorage |

---

## State Shape

```js
// Global state in App component
screen: "home" | "input" | "processing" | "output" | "library"

form: {
  idea: string,        // Campaign concept
  audience: string,    // Target audience description
  goal: string,        // Selected campaign goal (optional)
  type: string         // Campaign type ID (optional)
}

campaign: {
  id: string,
  title: string,
  objective: string,
  audienceInsight: string,
  journey: { awareness, consideration, conversion },
  messaging: { headline, tagline, coreMessage, toneOfVoice },
  channels: [{ name, tactic, priority }],
  kpis: [{ metric, target, timeframe }],
  optimizations: [string],
  budget: { recommended, split },
  inputs: { ...form },
  createdAt: ISO string
}

library: campaign[]   // Stored in localStorage as "campaignLibrary"
```

---

## AI Integration

**Endpoint:** `https://api.anthropic.com/v1/messages`  
**Model:** `claude-sonnet-4-20250514`  
**Max tokens:** `1000`  

**Prompt strategy:**
- System role: "senior marketing strategist"
- User inputs injected into structured prompt
- Returns: strict JSON only (no markdown fences)
- Parsed with `.replace(/```json|```/g, "").trim()` then `JSON.parse()`
- On parse failure: sets error state, returns user to input screen

---

## Campaign Types

```js
[
  { id: "",         label: "General",          emoji: "✦" },
  { id: "launch",   label: "Product Launch",   emoji: "🚀" },
  { id: "seasonal", label: "Seasonal",         emoji: "🌸" },
  { id: "awareness",label: "Brand Awareness",  emoji: "📣" },
  { id: "conversion",label: "Conversion Drive",emoji: "⚡" }
]
```

---

## Output Tabs

| Tab | Content Rendered |
|---|---|
| Strategy | Audience insight, messaging block, budget, optimizations |
| Journey | Awareness / Consideration / Conversion with color coding |
| Channels | Channel cards with priority badge (High / Medium / Low) |
| KPIs | Metric cards with target value and timeframe |

---

## Storage

- Key: `"campaignLibrary"` in `localStorage`
- Format: JSON array of campaign objects
- Max: 10 campaigns (oldest dropped on overflow)
- Clear: "Clear all" button in Library screen

---

## Copy Export Format

When user clicks "Copy", the clipboard receives:

```
CAMPAIGN: [title]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
OBJECTIVE: ...
AUDIENCE INSIGHT: ...
MESSAGING:
  Headline: ...
  Tagline: ...
  Core Message: ...
CUSTOMER JOURNEY:
  → Awareness: ...
  → Consideration: ...
  → Conversion: ...
CHANNELS:
  • [Name] [Priority]: [Tactic]
KPIs:
  • [Metric]: [Target] ([Timeframe])
OPTIMIZATIONS:
  1. ...
BUDGET: ...
Split: ...
```

---

## Design Tokens

```css
--bg:       #0a0a0f
--surface:  #12121a
--surface2: #1a1a26
--border:   rgba(255,255,255,0.07)
--accent:   #c8f135   /* Acid green */
--accent2:  #7b61ff   /* Purple */
--text:     #f0f0f8
--muted:    #6b6b80
--card:     #15151f
```

**Fonts:**
- `Playfair Display` — Display / hero text
- `Syne` — UI labels, buttons, body
- `DM Mono` — Metadata, code-like info, monospace fields

---

## Known Constraints

- No backend — all state is client-side
- No user auth — library is per-browser, not per-user
- API key must be injected at the platform level (not in source)
- `localStorage` is used for persistence (works in standard browsers, not in sandboxed iframe environments)
- Single JSX file — no separate CSS or JS modules

---

## Extension Points

If extending this app, priority additions would be:

1. **Export to PDF** — Campaign brief as downloadable document
2. **Multi-turn refinement** — Chat-style follow-up questions to the AI
3. **Campaign comparison view** — Side-by-side library compare
4. **Team sharing** — Export/import campaign JSON
5. **Supabase or Firebase backend** — Replace localStorage for persistence across devices

---

## Agent Instructions

When modifying or extending campaignOS:

- Keep all components in the single JSX file unless explicitly asked to split
- Maintain the dark editorial design system (do not introduce new color variables without replacing existing ones)
- All new screens should be added to the `screen` state union type and handled in the root `App` return
- AI prompt changes should preserve the strict JSON-only response format
- New campaign fields must be added to both the prompt template and the output rendering logic
- Do not add authentication flows, external routing libraries, or CSS-in-JS libraries — keep the stack minimal
