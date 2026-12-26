import { alchemyUpgrade } from "./alchemy-upgrade/index";
import { alchemy } from "./alchemy/index";
import weeklyBattleRun from "./weekly-battle";

export {
  weeklyBattleFetch,
  weeklyBattleGet,
  weeklyBattleOnChange,
} from "./weekly-battle";

export const world2Scripts = [weeklyBattleRun, alchemyUpgrade, alchemy];
