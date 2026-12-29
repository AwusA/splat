export type DriftDirection = "none" | "up" | "down" | "left" | "right";

const DOWN_WORDS = new Set([
  "down",
  "fall",
  "falling",
  "fell",
  "drop",
  "dropping",
  "sink",
  "sinking",
  "drown",
  "drowning",
  "low",
  "below",
  "under",
  "descend",
]);

const UP_WORDS = new Set([
  "up",
  "rise",
  "rising",
  "high",
  "higher",
  "float",
  "floating",
  "fly",
  "flying",
  "sky",
  "above",
  "ascend",
  "climb",
  "lift",
]);

const LEFT_WORDS = new Set(["left", "west"]);
const RIGHT_WORDS = new Set(["right", "east"]);

/**
 * Exact whole-word directional cue detector (punctuation stripped, lowercased).
 * Never performs substring matching (e.g. "slow"/"glow" will not match "low").
 * If opposing directions on the same axis appear in one line, cancels to "none".
 */
export function detectLineDriftDirection(line: string): DriftDirection {
  const words = line.split(/\s+/);
  let hasUp = false;
  let hasDown = false;
  let hasLeft = false;
  let hasRight = false;
  let first: DriftDirection = "none";

  for (const raw of words) {
    const w = raw.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (!w) continue;
    let dir: DriftDirection = "none";
    if (DOWN_WORDS.has(w)) {
      hasDown = true;
      dir = "down";
    } else if (UP_WORDS.has(w)) {
      hasUp = true;
      dir = "up";
    } else if (LEFT_WORDS.has(w)) {
      hasLeft = true;
      dir = "left";
    } else if (RIGHT_WORDS.has(w)) {
      hasRight = true;
      dir = "right";
    }
    if (dir !== "none" && first === "none") {
      first = dir;
    }
  }

  if ((hasUp && hasDown) || (hasLeft && hasRight)) {
    return "none";
  }
  return first;
}
