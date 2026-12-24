import { alchemy } from "./alchemy";
import { findAttackSkill } from "./attack-bar";
import { codex } from "./codex";
import { quickRef } from "./quick-ref";
import { ui } from "./ui";

/**
 * Navigation scripts for moving between different UI screens
 */
export const navigation = {
  ui,
  codex,
  quickRef,
  alchemy,
  findAttackSkill,
} as const;
