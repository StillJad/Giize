import { memePack2026 } from "./MemePack2026.js";

type MemeReference = { match: RegExp; context: string };

export const hangingTree = /^(?:(?:are you[,\s]+)?are you coming to (?:the|le) tree|are you[,\s]+are you)[?!.…\s]*$/i;

// Original summaries based on Know Your Meme's year/month roundups,
// YouTube's June 2025 trends report, and BU Today's 2026 meme roundup.
const references: MemeReference[] = [
  { match: /\bcoming to (?:the|le) tree\b|\bhanging tree\b|\bthe system was (?:never|not) designed for you to win\b/i, context: "The Hanging Tree is a Hunger Games: Mockingjay reference, revived in dramatic conveyor-belt and phonk edits. Treat the repeated question as a meme cue; riff in your own words." },
  { match: /\b(?:italian brainrot|tralalero tralala|bombardiro crocodilo|ballerina cappuccina|tung tung tung sahur|67 rizzmas)\b/i, context: "Italian Brainrot is a 2025 wave of surreal AI creatures; the wooden drum figure Tung Tung Tung Sahur is a related Indonesian meme often lumped in with it." },
  { match: /^(?:6[ -]?7|six[ -]seven)(?:[.!?\s]+)?$|\b(?:six seven|6-7 kid|scp[ -]?067|67 meme)\b/i, context: "Six-Seven is a deliberately contextless 2025 chant, often paired with a hand gesture and basketball clips. Avoid assigning it a definite meaning." },
  { match: /\bjet2(?:holidays?| holidays?)?\b/i, context: "Jet2 holiday edits pair upbeat travel-ad audio with chaotic holiday mishaps." },
  { match: /\b(?:aura farm(?:ing|er)?|aura points|boat kid|pacu jalur)\b/i, context: "Aura farming means looking effortlessly cool for imaginary points; the Indonesian boat-race dancer was a major example." },
  { match: /\b100 men (?:v(?:s\.?)?|versus|against) (?:1|one|a) gorilla\b/i, context: "Viral 2025 hypothetical where the internet argues whether 100 humans could beat one gorilla." },
  { match: /\bchicken jockey\b|\bflint and steel\b/i, context: "Minecraft Movie theater memes where fans cheered recognizable game moments and Steve's dramatic item callouts." },
  { match: /\b(?:labubu|dubai chocolate|performative male)\b/i, context: "2025 internet status-symbol mashups paired Labubu charms, matcha, and Dubai chocolate; performative male jokes tease curated trend-following." },
  { match: /\b(?:ghibli[- ]style|ghibli[- ]gate|ghiblification)\b/i, context: "2025 viral wave of AI-generated portraits inspired by Studio Ghibli animation." },
  { match: /\b(?:saori araki|japanese salarywoman)\b/i, context: "Saori Araki's viral office outfit and folder photo became a deadpan reaction template." },
  { match: /\b(?:doakes|surprise motherfucker)\b/i, context: "James Doakes from Dexter is used as a reaction to catching someone acting suspicious." },
  { match: /\b(?:great meme reset|meme reset (?:of )?2026)\b/i, context: "The Great Meme Reset was a tongue-in-cheek proposal to start 2026 by reviving older meme formats." },
  { match: /\b(?:skeleton banging shield|skyrim skeleton|shield skeleton)\b/i, context: "A yelling Skyrim skeleton bangs its shield; it's a chaotic reaction for frustration or determination." },
  { match: /\b(?:punch the monkey|punch(?:'s)? orangutan plush|punch the macaque)\b/i, context: "Punch the baby macaque went viral with his orangutan plush. Usually use a warm reaction." },
  { match: /\b(?:huss huss|huss valley|funky ehh)\b/i, context: "Huss Valley is a made-up chaotic short-video setting filled with surreal characters and recurring sounds; repeated Huss became a recognizable bit." },
  { match: /\bjupiter incident 2011\b/i, context: "A short-form absurd fake-lore meme. Don't present it as a real historical event." },
  { match: /\b(?:he is 20 years old|kane parsons)\b/i, context: "The internet repeated Kane Parsons's age so often in Backrooms coverage that the line itself became a meme." },
  { match: /\b(?:scubaaaa+|nick wilde scuba)\b/i, context: "Short-form reaction meme featuring a low-resolution Nick Wilde dance." },
  { match: /\b(?:ultra zoom woman face|roblox woman face)\b/i, context: "Roblox avatar close-up used as a deadpan reaction when all you can do is smile." },
  { match: /\b(?:ai karen|ai interviewer karen)\b/i, context: "Viral comedy videos of a fictional AI interviewer with deadpan, cutting responses." },
  { match: /\bconcerned turtle\b/i, context: "A wide-eyed animated turtle reaction suggesting quiet alarm or unease." },
  { match: /\b(?:nicky hilton|lobster salad meme)\b/i, context: "A viral story about a nanny ordering lobster salad became a joke about complaints over fancy food." },
  { match: /\b(?:the hungah games|caesar flickerman)\b/i, context: "Caesar Flickerman's exaggerated Hunger Games delivery became a dramatic reaction meme." },
  { match: /\b(?:2027 (?:will|is going to) be my year)\b/i, context: "Recurring end-of-year joke where all the previous ‘my year’ predictions are crossed out." },
];

const extraReferences: MemeReference[] = memePack2026.map(([aliases, context]) => ({
  match: new RegExp(`(?<![\\p{L}\\p{N}])(?:${aliases.split("|").map(alias => alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "iu"),
  context,
}));
const catalog = [...references, ...extraReferences];
export const memeReferenceCount = catalog.length;
export const memeLibraryInfo = `You have a curated library of ${memeReferenceCount} internet references, including 2026 memes and older formats still used in chat. You have no live meme rankings or stats.`;

export function matchingMemes(prompt: string, reference?: string) {
  const relevant = catalog.filter(entry => entry.match.test(prompt));
  if (!relevant.length && reference && /^(?:what(?:'s| is) that(?: meme)?|where(?:'s| is) that from|what meme is that)[?!.\s]*$/i.test(prompt)) {
    relevant.push(...catalog.filter(entry => entry.match.test(reference)));
  }
  return relevant.slice(0, 3).map(entry => entry.context);
}
