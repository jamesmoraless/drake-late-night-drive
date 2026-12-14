import { expect, test, type Page } from '@playwright/test';

interface Crib {
  go(x: number, z: number, yaw?: number, pitch?: number): void;
  use(): void;
  where(): { x: number; z: number; room: string | null; target: string | null };
  things(): { id: string; x: number; z: number; reach: number; egg: string | null }[];
  colliders(): { x0: number; x1: number; z0: number; z1: number; door?: boolean }[];
}
declare global {
  interface Window {
    __crib: Crib;
  }
}

const go = (page: Page, x: number, z: number, yaw = 0, pitch = 0) =>
  page.evaluate(([px, pz, py, pp]) => window.__crib.go(px!, pz!, py, pp), [x, z, yaw, pitch]);

async function walkIn(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('/drizzy-crib');
  await expect(page.getByRole('heading', { name: "Drizzy's Crib" })).toBeVisible();
  await page.getByRole('button', { name: 'Walk in' }).click();
  await expect(page.getByTestId('room')).toHaveText('Forecourt');
  return errors;
}

test.describe("Drizzy's Crib", () => {
  test('walks from the gate through the rooms, opening doors and drawers', async ({ page }) => {
    const errors = await walkIn(page);
    await page.screenshot({ path: 'screenshots/26-crib-forecourt.png' });

    // The front door blocks the way until it is opened.
    await go(page, 0, 23, 0);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(700);
    expect((await page.evaluate(() => window.__crib.where())).z).toBeGreaterThan(22);
    await page.keyboard.up('KeyW');
    await go(page, 0, 22.9, 0);
    await expect(page.getByTestId('prompt')).toContainText('Open the front door');
    await page.keyboard.press('KeyE');
    await page.keyboard.down('KeyW');
    await expect(page.getByTestId('room')).toHaveText('Front Hall');
    await expect(page.getByTestId('room')).toHaveText('Great Room');
    await page.keyboard.up('KeyW');
    await page.screenshot({ path: 'screenshots/27-crib-great-room.png' });

    // The watch drawer.
    await go(page, 15, -0.2, Math.PI, -0.55);
    await expect(page.getByTestId('room')).toHaveText('Bedroom');
    await expect(page.getByTestId('prompt')).toContainText('Open the watch drawer');
    await page.getByTestId('prompt').click();
    await expect(page.getByTestId('caption')).toContainText('Twelve watches');
    await expect(page.getByTestId('prompt')).toContainText('Close the watch drawer');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'screenshots/28-crib-watch-drawer.png' });

    // The hat.
    await go(page, 13.6, -7.6, 0.25, -0.45);
    await expect(page.getByTestId('prompt')).toContainText('Try on the hat');
    await page.keyboard.press('KeyE');
    await expect(page.getByTestId('caption')).toContainText('Anita Max Wynn');
    await expect(page.locator('.crib-brim')).toBeVisible();
    await page.keyboard.press('KeyE');
    await expect(page.locator('.crib-brim')).toBeHidden();

    // The secret vault behind the bookshelf.
    await go(page, -18.5, -8, 0);
    await expect(page.getByTestId('room')).toHaveText('Studio');
    await page.keyboard.press('KeyE');
    await expect(page.getByTestId('caption')).toContainText('vault');
    await page.keyboard.down('KeyW');
    await expect(page.getByTestId('room')).toHaveText('The Vault');
    await page.keyboard.up('KeyW');

    // The pool.
    await go(page, 0, -11.2, 0, -0.15);
    await expect(page.getByTestId('room')).toHaveText('The Pool');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'screenshots/29-crib-pool.png' });

    // The garage holds every car from the game.
    await go(page, 20.5, 17.7, 0.9, -0.05);
    await expect(page.getByTestId('room')).toHaveText('Garage');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'screenshots/30-crib-garage.png' });

    await expect(page.getByTestId('finds')).toContainText(/Found [3-9] of \d+/);
    expect(errors).toEqual([]);
  });

  test('is sealed, and everything in it can be reached on foot', async ({ page }) => {
    await walkIn(page);
    const result = await page.evaluate(() => {
      const crib = window.__crib;
      const walls = crib.colliders().filter((c) => !c.door);
      const r = 0.38;
      const step = 0.25;
      const blocked = (x: number, z: number) => walls.some((c) => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r);
      const start = crib.where();
      const seen = new Set<string>();
      const queue: [number, number][] = [[Math.round(start.x / step), Math.round(start.z / step)]];
      seen.add(queue[0]!.join(','));
      let escaped = false;
      while (queue.length && !escaped) {
        const [i, j] = queue.pop()!;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const ni = i + di;
          const nj = j + dj;
          if (Math.abs(ni * step) > 80 || Math.abs(nj * step) > 80) escaped = true;
          const key = `${ni},${nj}`;
          if (seen.has(key) || blocked(ni * step, nj * step)) continue;
          seen.add(key);
          queue.push([ni, nj]);
        }
      }
      const cells = [...seen].map((key) => key.split(',').map((n) => Number(n) * step) as [number, number]);
      const unreachable = crib
        .things()
        .filter((t) => !cells.some(([x, z]) => Math.hypot(x - t.x, z - t.z) < t.reach * 0.8))
        .map((t) => t.id);
      return { escaped, unreachable, things: crib.things().length };
    });
    expect(result.escaped).toBe(false);
    expect(result.unreachable).toEqual([]);
    expect(result.things).toBeGreaterThan(40);
  });

  test('works with touch on a phone', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto('/drizzy-crib');
    await expect(page.getByText('Left thumb to walk')).toBeVisible();
    await page.getByRole('button', { name: 'Walk in' }).tap();
    await go(page, 0, 22.9, 0);
    await expect(page.getByTestId('prompt')).toContainText('Open the front door');
    await page.getByTestId('prompt').tap();
    await expect(page.getByTestId('prompt')).toContainText('Close the front door');
    await page.screenshot({ path: 'screenshots/31-crib-mobile.png' });
    await context.close();
  });
});
