// The colour of each lab, the same as in the charts on artificialanalysis.ai. That site has no dark mode, so labs
// whose colour would be hard to see on a dark popup have a second one here.
const LABS = [
  { models: /opus|sonnet|haiku|fable/, light: "#cc785c" },
  { models: /gpt|codex|\bo\d/, light: "#1f1f1f", dark: "#e6e6e6" },
  { models: /gemini|gemma/, light: "#34a853" },
  { models: /grok/, light: "#736cd3" },
  { models: /(mi|mini|dev|code|magi)stral/, light: "#f32e02" },
  { models: /llama|\bmuse/, light: "#0089f4" },
  { models: /deepseek/, light: "#2243e6", dark: "#6078f2" },
  { models: /qwen/, light: "#ff7018" },
  { models: /kimi/, light: "#047afe" },
  { models: /\bglm/, light: "#1c7ff8" },
  { models: /minimax/, light: "#eb3568" },
  { models: /nemotron/, light: "#76b900" },
  { models: /\bnova\b/, light: "#ff9900" },
  { models: /\bmimo/, light: "#ff6900" },
  { models: /hunyuan|\bhy\d/, light: "#5cb9ff" },
  { models: /\bstep-/, light: "#00f5e7" },
  { models: /\bphi-|\bmai-/, light: "#0078d5" },
  { models: /\bswe-/, light: "#2200ff", dark: "#7f6bff" },
];
/** For labs without a colour there, in order of first use. */
const SPARE = [
  { light: "#00b894", dark: "#00a888" },
  { light: "#ee7fac", dark: "#e24d8b" },
  { light: "#f2a600", dark: "#d28e05" },
];

/** Returns a function that finds a model's lab. Models of one lab get the same object. */
export function labFinder() {
  const others = new Map();
  return (model) => {
    const name = model.toLowerCase();
    const known = LABS.find((lab) => lab.models.test(name));
    if (known) return known;
    const word = /^[a-z]+/.exec(name)?.[0] ?? name;
    if (!others.has(word)) others.set(word, SPARE[others.size] ?? {});
    return others.get(word);
  };
}
