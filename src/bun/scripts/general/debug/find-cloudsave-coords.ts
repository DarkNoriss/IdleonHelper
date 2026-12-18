import type { HsvMatcher, Point, Sighting } from "../../../game/game";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";

const WHITE: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 1 },
  upper: { h: 192, s: 255, v: 255 },
};

const PLAY: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const pointsOf = (sightings: Sighting[]): Point[] =>
  sightings.map((s) => s.point);

const ROW_Y_TOLERANCE = 30;

const sortFeet = (points: Point[]): Point[] => {
  const sortedByY = [...points].sort((a, b) => a.y - b.y);
  const rows: Point[][] = [];
  for (const p of sortedByY) {
    const row = rows.find((r) => Math.abs(r[0]!.y - p.y) <= ROW_Y_TOLERANCE);
    if (row) {
      row.push(p);
    } else {
      rows.push([p]);
    }
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
  }
  return rows.flat();
};

export default defineScript({
  id: "general.debug.findCloudsaveCoords",
  name: "Debug: Find Cloudsave Coords",
  run: async ({ game }) => {
    logger.log("findCloudsaveCoords - start - run while on the main menu");

    const white = await game.waitFor({
      page_back: { image: "main-menu/page_back", matcher: WHITE },
      page_next: { image: "main-menu/page_next", matcher: WHITE },
      player_feet: { image: "main-menu/player_feet", matcher: WHITE },
    });

    const playPoints = pointsOf(
      await game.waitFor({ image: "main-menu/play", matcher: PLAY })
    );

    const pageBack = pointsOf(white.page_back);
    const pageNext = pointsOf(white.page_next);
    const playerFeet = sortFeet(pointsOf(white.player_feet));

    logger.log(
      `findCloudsaveCoords - page_back matches=${pageBack.length} ${JSON.stringify(pageBack)}`
    );
    logger.log(
      `findCloudsaveCoords - page_next matches=${pageNext.length} ${JSON.stringify(pageNext)}`
    );
    logger.log(
      `findCloudsaveCoords - play matches=${playPoints.length} ${JSON.stringify(playPoints)}`
    );
    logger.log(
      `findCloudsaveCoords - player_feet matches=${playerFeet.length} (sorted top-row L-R, bottom-row L-R) ${JSON.stringify(playerFeet)}`
    );

    for (let i = 0; i < playerFeet.length; i++) {
      const p = playerFeet[i]!;
      logger.log(`findCloudsaveCoords - feet[${i + 1}] = (${p.x}, ${p.y})`);
    }

    logger.log("findCloudsaveCoords - done");
  },
});
