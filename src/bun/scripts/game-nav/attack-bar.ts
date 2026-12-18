import type { Game } from "../../game/game";
import { logger } from "../../utils/logger";

const ATTACKS_ICON = "ui/attacks/attacks";
const ARROW_DOWN = "ui/attacks/attack_arrow_down";
const MAX_ATTEMPTS = 12;

// Opens the attack bar if collapsed, scrolls down through pages until the
// target skill image is visible, then clicks it. Returns true if clicked.
export const findAttackSkill = async (
  skillImage: string,
  game: Game,
  skillName = "skill"
): Promise<boolean> => {
  logger.log(`Looking for ${skillName} on attack bar...`);

  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const visible = await game.look({
      target: { image: skillImage },
      arrowDown: { image: ARROW_DOWN },
      attacks: { image: ATTACKS_ICON },
    });

    const skill = visible.target[0];
    if (skill) {
      await game.click(skill.point);
      return true;
    }
    const arrowDown = visible.arrowDown[0];
    if (arrowDown) {
      await game.click(arrowDown.point);
      continue;
    }
    const attacks = visible.attacks[0];
    if (attacks) {
      logger.log("Attacks bar collapsed, opening...");
      await game.click(attacks.point);
      continue;
    }
    break;
  }

  return false;
};
