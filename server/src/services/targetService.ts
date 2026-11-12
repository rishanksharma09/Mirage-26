import fs from 'node:fs';
import path from 'node:path';
import { HeistTarget } from '@mirage/shared';

class TargetService {
  private targets: Map<string, HeistTarget> = new Map();

  constructor() {
    this.loadTargets();
  }

  private loadTargets(): void {
    try {
      const candidatePaths = [
        path.resolve(process.cwd(), '../data/targets.json'),
        path.resolve(process.cwd(), 'data/targets.json'),
        path.resolve(process.cwd(), '../data/prev_year_questions.json'),
        path.resolve(process.cwd(), 'data/prev_year_questions.json'),
      ];

      const filePath = candidatePaths.find((p) => fs.existsSync(p));

      if (filePath) {
        const raw: HeistTarget[] = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        raw.forEach((t) => this.targets.set(t.id, t));
        console.log(`[TargetService] Loaded ${this.targets.size} unified targets from ${path.basename(filePath)}`);
      } else {
        console.warn('[TargetService] Warning: Could not locate targets JSON file.');
      }
    } catch (err) {
      console.error('[TargetService] Error loading targets:', err);
    }
  }

  public getAllTargets(): HeistTarget[] {
    return Array.from(this.targets.values());
  }

  public getTargetById(id: string): HeistTarget | undefined {
    return this.targets.get(id);
  }

  /**
   * Returns a random target that the team has NOT yet collected.
   */
  public getRandomTarget(excludeIds: string[] = []): HeistTarget | null {
    const available = Array.from(this.targets.values()).filter(
      (t) => !excludeIds.includes(t.id)
    );

    if (available.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * available.length);
    return available[randomIndex];
  }

  /**
   * Returns the designated COS location for the surprise security scan
   */
  public getCOSCheckpoint(): HeistTarget | undefined {
    return Array.from(this.targets.values()).find((t) =>
      t.location.toLowerCase().includes('cos')
    );
  }
}

export const targetService = new TargetService();

