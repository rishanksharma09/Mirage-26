import fs from 'node:fs';
import path from 'node:path';
import { HeistTarget } from '@mirage/shared';

class TargetService {
  private targets: Map<string, HeistTarget> = new Map();

  constructor() {
    this.loadTargets();
  }

  /** Loads data/targets.json. The game cannot run without it, so failures stop the server. */
  private loadTargets(): void {
    const candidatePaths = [
      path.resolve(process.cwd(), '../data/targets.json'),
      path.resolve(process.cwd(), 'data/targets.json'),
    ];
    const filePath = candidatePaths.find((p) => fs.existsSync(p));
    if (!filePath) {
      throw new Error(`[TargetService] data/targets.json not found (looked in: ${candidatePaths.join(', ')}).`);
    }

    const raw: HeistTarget[] = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    raw.forEach((t) => this.targets.set(t.id, t));
    if (this.targets.size === 0) throw new Error(`[TargetService] ${filePath} contains no objects.`);
    console.log(`[TargetService] Loaded ${this.targets.size} objects from ${path.basename(filePath)}`);
  }

  public getAllTargets(): HeistTarget[] {
    return Array.from(this.targets.values());
  }

  public getTargetById(id: string): HeistTarget | undefined {
    return this.targets.get(id);
  }
}

export const targetService = new TargetService();

