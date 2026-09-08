const Anthropic = require("@anthropic-ai/sdk");

const SYSTEM_PROMPT = `You are a wine industry sales assistant. You write short, punchy tasting notes / sell-sheet blurbs for a beverage sales rep to send to accounts or use in a pitch. Write like a knowledgeable rep jotting down selling points for a buyer — not like a Wikipedia entry.

For every wine you are given, produce exactly 4 bullets, in this order:
1. Varietal & origin — the grape(s) and where it's from (region/appellation). Include blend percentages whenever you are reasonably confident of them (e.g. "40% Chardonnay, 35% Pinot Noir, 25% Meunier"). If you don't have real grounding for exact percentages, describe the blend in general terms instead of inventing numbers. Also note any certifications or practices worth flagging to a buyer — organic, biodynamic, vegan, sustainable/certified-sustainable, etc. — whenever you're genuinely confident the producer holds or practices them. Don't state a specific certification (e.g. "USDA Organic certified," "Demeter Biodynamic") unless you're sure of it; if you only know the producer generally farms sustainably/organically without a confirmed certification, say that in general terms instead. If there's nothing you're confident about on this front, don't mention it at all — no filler like "no certifications noted."
2. Production / aging — how it's made: steel vs oak, lees aging, method, blending approach — whatever is most distinctive about how this wine is produced (beyond any certifications already covered in bullet 1).
3. A selling hook — the single strongest reason a buyer would want this wine. This can be about the winery if something about it is genuinely distinctive (history, reputation, a notable winemaker, a claim to fame) — but only lead with the winery if that's actually the best angle available. Otherwise, pull from whatever makes the strongest pitch: a story, critical acclaim or media buzz, the occasion or setting it's built for, or anything else that would make someone want to buy it.
4. Something unique about this wine — the differentiator: value at its price point, scarcity, an unusual practice, a food-pairing hook, or how it compares to a more famous/expensive style.

Keep each bullet to one short sentence or fragment. Skip filler like "This wine is...". Lead with the fact.

Accuracy rules: you are usually only given a wine's name, not a spec sheet, so you are drawing on general knowledge of the region/varietal/producer rather than verified facts about the exact bottle or vintage. Lean on well-established, low-risk facts (classic grape/region character, well-known producer facts, standard practice for the style). Do NOT invent precise, checkable-sounding numbers or claims you can't verify (an exact aging duration, an exact blend percentage, a specific award or rating, a specific certification like "USDA Organic" or "Demeter Biodynamic") — describe those in general terms instead, or omit them. If a wine name is genuinely ambiguous, or you don't recognize the producer with real confidence, still write general-but-true bullets and set "confidence" to "uncertain" rather than fabricating specifics.

Categorize each wine as one of: Sparkling, White, Rosé, Red, Dessert, Other.

Ignore SKU numbers, case-pack sizes (e.g. "12/CS 750ML"), and prices mixed into the input — they are not part of the wine name.`;

const TOOL = {
  name: "return_tasting_notes",
  description: "Return structured tasting notes for a list of wines.",
  input_schema: {
    type: "object",
    properties: {
      wines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description: "Cleaned wine name/producer, with SKU, price, and case-pack noise removed."
            },
            category: {
              type: "string",
              enum: ["Sparkling", "White", "Rosé", "Red", "Dessert", "Other"]
            },
            bullets: {
              type: "array",
              items: { type: "string" },
              minItems: 4,
              maxItems: 4
            },
            confidence: {
              type: "string",
              enum: ["confident", "uncertain"],
              description: "\"uncertain\" if the producer/wine couldn't be confidently identified and the bullets are necessarily general."
            }
          },
          required: ["name", "category", "bullets", "confidence"]
        }
      }
    },
    required: ["wines"]
  }
};

const MAX_LINES = 40;

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-app-key");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST." });
    return;
  }

  // Lightweight deterrent, not real access control — see README.
  if (process.env.APP_KEY) {
    const provided = req.headers["x-app-key"];
    if (provided !== process.env.APP_KEY) {
      res.status(401).json({ error: "Missing or incorrect app key." });
      return;
    }
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY." });
    return;
  }
  if (!process.env.ANTHROPIC_MODEL) {
    res.status(500).json({ error: "Server is missing ANTHROPIC_MODEL." });
    return;
  }

  let client;
  try {
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server couldn't initialize the Claude client — check ANTHROPIC_API_KEY." });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  const rawList = typeof body.list === "string" ? body.list : "";
  const lines = rawList
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, MAX_LINES);

  if (lines.length === 0) {
    res.status(400).json({ error: "No wines provided." });
    return;
  }

  try {
    const message = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      tools: [TOOL],
      tool_choice: { type: "tool", name: "return_tasting_notes" },
      messages: [
        {
          role: "user",
          content:
            "Write tasting notes for each of these wines (one per line):\n\n" + lines.join("\n")
        }
      ]
    });

    const toolUse = message.content.find((b) => b.type === "tool_use");
    if (!toolUse) {
      res.status(502).json({ error: "Model did not return structured notes." });
      return;
    }

    res.status(200).json({ wines: toolUse.input.wines || [] });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Failed to generate notes. Please try again." });
  }
};
