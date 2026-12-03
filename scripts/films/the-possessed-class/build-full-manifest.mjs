// Build the FULL-FILM manifest for the-possessed-class mirror-dance: a ~30-shot
// beat-cut POOL (CINEMA MIND valid) covering the song's sections. ONE consistent
// dancer description anchors every prompt; each shot varies mirror config, pose,
// camera move, and color accent by section. Generated via CF Workers AI seedance-2.5
// (keyless) then beat-cut to the full 5:01 track (STITCH_ONLY=1 BEATCUT=1 FULL=1).
// Prompts stay in the "elegant/graceful/cream-gown/bare-shoulder" lane (NOT "sheer")
// so seedance output moderation doesn't force re-gens.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/Apple/emdash/repositories/bz.rocks';
const OUT = path.join(ROOT, 'scripts/films/the-possessed-class/manifest.json');

const DANCER = 'a stunningly beautiful woman with long dark hair in an elegant flowing cream silk gown, bare shoulders, graceful and sensual, photoreal skin';

// 6 sections × 5 shots = 30. Each: {phase, light, mirror, [poses], [cams]}
const SECTIONS = [
  { id: 's0', title: 'Cool Awakening', phaseStart: 'still', phaseEnd: 'waking',
    light: 'cold teal-blue light with soft rim', mirror: 'an infinite funhouse hall of mirrors receding to infinity',
    emoStart: 'dormant stillness', emoEnd: 'awakening' },
  { id: 's1', title: 'Warm Reflections', phaseStart: 'waking', phaseEnd: 'flowing',
    light: 'warm amber light and golden rim', mirror: 'a curved room of floor-to-ceiling mirrors',
    emoStart: 'awakening', emoEnd: 'flowing grace' },
  { id: 's2', title: 'Cracked Glass', phaseStart: 'flowing', phaseEnd: 'fracturing',
    light: 'cold blue light with a scarlet accent', mirror: 'a hall of cracked and shard-broken mirrors fracturing her reflection',
    emoStart: 'flowing grace', emoEnd: 'intensity' },
  { id: 's3', title: 'Kaleidoscope', phaseStart: 'fracturing', phaseEnd: 'blooming',
    light: 'jewel-tone magenta and violet light', mirror: 'a kaleidoscopic dome of mirrors multiplying her in perfect symmetry',
    emoStart: 'intensity', emoEnd: 'hypnotic bloom' },
  { id: 's4', title: 'Neon Grid', phaseStart: 'blooming', phaseEnd: 'soaring',
    light: 'electric cyan and green neon light', mirror: 'a grid of neon-edged mirror panels reflecting her endlessly',
    emoStart: 'hypnotic bloom', emoEnd: 'soaring energy' },
  { id: 's5', title: 'Golden Finale', phaseStart: 'soaring', phaseEnd: 'triumphant',
    light: 'radiant golden light', mirror: 'an endless tunnel of mirrors spiraling hundreds of reflections around her',
    emoStart: 'soaring energy', emoEnd: 'ecstatic triumph' },
];

const POSES = [
  'rises into a slow graceful arabesque', 'spins elegantly with her gown sweeping through the air',
  'extends one arm toward her own reflection', 'flows through a low sensual floor movement',
  'arches into a graceful backbend', 'walks gracefully between the mirrors trailing silk',
  'sweeps both arms upward in a triumphant pose', 'turns sharply, hair and fabric whirling',
  'kneels and reaches upward', 'twirls, her gown blooming outward',
];
const CAMS = [
  'the camera slowly orbits around her', 'a smooth push-in toward her', 'a slow pullback revealing the mirrors',
  'the camera cranes up and rotates', 'a tracking move gliding past the mirrors', 'the camera spins with her', 'a low-angle orbit',
];
const CINE = ', mirrors multiplying her reflections to infinity, fine-art fashion film, dramatic chiaroscuro, 2.39 cinematic, fine film grain, hyper-real photoreal, no text, no watermark';

const shots = [];
const scenes = [];
let poseI = 0, camI = 0, shotGlobal = 0;
SECTIONS.forEach((sec, si) => {
  const secShots = [];
  for (let k = 0; k < 5; k++) {
    const id = `p${String(shotGlobal).padStart(2, '0')}`;
    const pose = POSES[poseI++ % POSES.length];
    const cam = CAMS[camI++ % CAMS.length];
    const veoPrompt = `${DANCER} ${pose} inside ${sec.mirror}; ${cam}. ${sec.light}${CINE}.`;
    shots.push({
      id, sceneId: sec.id, index: k, durationSec: 6,
      subject: 'the dancer', environment: `${sec.mirror}, ${sec.light}`,
      action: pose.replace(/^(she )?/, 'she ').replace('she she ', 'she '),
      cameraFraming: k % 2 ? 'medium' : 'wide',
      cameraMovement: cam.includes('orbit') ? 'orbit' : cam.includes('push') ? 'push-in' : cam.includes('pullback') ? 'pullback' : cam.includes('crane') ? 'crane' : cam.includes('track') ? 'tracking' : cam.includes('spin') ? 'orbit' : 'orbit',
      lensIntention: 'anamorphic', lighting: sec.light, emotionalIntention: sec.emoEnd,
      temporalProgression: `${pose} as ${cam}`,
      continuityConstraints: ['2.39 letterbox', 'mirror-dominated', 'consistent dancer', 'no text', 'tasteful'],
      referenceAssets: ['dancer', 'mirror-hall'], startStateRef: `phase=${sec.phaseStart}`, endStateRef: `phase=${sec.phaseEnd}`,
      transition: 'cut',
      audio: { dialogue: false, music: true, sfx: ['sub pulse', 'mirror shimmer'], silence: false },
      model: { provider: 'cloudflare-workers-ai', modelId: 'bytedance/seedance-2.5', rationale: 'CF-native keyless video rail (wrangler OAuth ai:write), one model = consistent look. 720p 6s, CF-billed.', estCostUsd: 0.36, dryRun: false },
      qualityConstraints: ['photoreal', 'mirrors dominate', 'no text'],
      keyframePrompt: `${DANCER} ${pose}, ${sec.mirror}, ${sec.light}, 2.39`,
      veoPrompt, useHeroAsFirstFrame: false, seedanceRef: false,
      negativePrompt: 'cartoon, anime, CGI, plastic skin, deformed, extra limbs, floating, warped face, text, watermark, nudity, explicit',
    });
    secShots.push(id);
    shotGlobal++;
  }
  scenes.push({
    id: sec.id, index: si, title: sec.title,
    narrativePurpose: `The dance's ${sec.title} movement — ${sec.mirror} in ${sec.light}.`,
    protagonist: 'dancer', objective: `the dancer expresses the ${sec.title} movement through the mirrors`,
    opposition: 'the infinite reflections threaten to overwhelm the real her',
    visibleActions: [
      { subject: 'dancer', action: `dances through ${sec.mirror}`, subtext: 'claiming the mirror world' },
      { subject: 'dancer', action: `moves into the ${sec.phaseEnd} of the dance`, subtext: 'the dance escalates' },
    ],
    decision: 'she gives herself fully to the movement',
    change: `the dance moves from ${sec.phaseStart} to ${sec.phaseEnd}`,
    consequence: 'the energy carries into the next movement',
    audienceLearns: `she is the living center of ${sec.mirror}`,
    emotionalStateStart: sec.emoStart, emotionalStateEnd: sec.emoEnd,
    startState: { phase: sec.phaseStart }, endState: { phase: sec.phaseEnd }, justifiedStateChanges: [],
    causedByPreviousVia: si === 0 ? null : 'therefore', setupPayoffRefs: [], durationSec: 30,
  });
});

const manifest = {
  id: 'the-possessed-class', createdAtIso: '2026-12-03T00:00:00Z',
  brief: {
    concept: 'A drop-dead-gorgeous woman dances artistically through an ever-shifting funhouse of mirrors — six movements of color and reflection, rotating photography, mirror-dominated, for the full song.',
    durationSec: 301, aspectRatio: '2.39:1',
    mood: 'sensual, hypnotic, gorgeous; six color movements through infinite mirrors', format: 'music-video',
    song: { title: 'The Possessed Class', bpm: 140, lyrics: 'What if this? What if that? They called us the possessed class.' },
  },
  logline: 'A breathtaking woman dances through six movements of an infinite mirror funhouse while the camera orbits and her reflections multiply.',
  synopsis: 'Thirty shots of one gorgeous dancer moving through six mirror worlds — cool awakening, warm reflections, cracked glass, kaleidoscope, neon grid, golden finale — beat-cut to the full track, rotating photography throughout, mirrors dominating every frame.',
  characters: [{ id: 'dancer', name: 'The Dancer', description: DANCER, state: {}, externalGoal: 'to dance freely through the hall of mirrors', internalNeed: 'to find her true self among infinite reflections', contradiction: 'the mirrors multiply her endlessly', voice: 'moves instead of speaks', vulnerabilities: ['losing herself in the reflections'], blindSpots: [], relationships: {} }],
  locations: [{ id: 'mirror-hall', name: 'The Mirror Funhouse', description: 'An ever-shifting funhouse of mirrors — infinite halls, cracked glass, kaleidoscope domes, neon grids, golden tunnels.', state: {} }],
  props: [], wardrobe: [{ id: 'cream-gown', name: 'Cream Silk Gown', description: 'A flowing cream silk gown, elegant and sensual.', state: {} }],
  setupPayoffs: [],
  emotionalTrajectory: ['dormant stillness', 'awakening', 'flowing grace', 'intensity', 'hypnotic bloom', 'soaring energy', 'ecstatic triumph'],
  scenes, shots,
  budget: { maxUsd: 20, spentUsd: 0, requireApproval: false },
  qualityAcceptance: ['one consistent gorgeous dancer across all shots', 'every frame mirror-dominated with rotating photography', 'six distinct color movements', 'beat-cut to the full 5:01 track', 'tasteful fine-art (model output ceiling)', '2.39 letterbox, no text'],
};

writeFileSync(OUT, JSON.stringify(manifest, null, 2));
console.log(`wrote ${shots.length} shots / ${scenes.length} scenes → ${path.relative(ROOT, OUT)}`);
