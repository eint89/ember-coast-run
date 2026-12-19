// Ember Coast Run — hand-in program.
// Copies game/ and screenshots/ from this repository to the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes
// dossier.json with the kit's buildDossier, byte for byte as the gate
// rebuilds it. Deterministic: same repository in, same bytes out.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// This bounty's gate caps: 160 KiB of dossier text, at most 4 screenshots of
// 256 KiB, game/ at most 993 entries and 48 MiB, paths at most 1000 bytes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  const dossier = buildDossier(repoRoot, CAPS);
  rmSync(join(outputDir, 'game'), { recursive: true, force: true });
  rmSync(join(outputDir, 'screenshots'), { recursive: true, force: true });
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  // Read back what landed: a hand-in that cannot see its own output is a bug,
  // not a success. The gate wants index.html plus 3-4 screenshots beside it.
  const shots = readdirSync(join(outputDir, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n));
  if (!existsSync(join(outputDir, 'game', 'index.html')) || shots.length < 3 || shots.length > 4) {
    throw new Error(`hand-in incomplete: index=${existsSync(join(outputDir, 'game', 'index.html'))} screenshots=${shots.length}`);
  }
  console.log(`handed in: game/ + ${shots.length} screenshots + dossier.json (${dossier.length} bytes) -> ${outputDir}`);
}

handIn();
