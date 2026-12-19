/**
 * The Sushi settings' one default rule (`SushiSettings`): each switch is on
 * unless the player turned it off.
 */
export const settingOn = (flag: boolean | undefined): boolean => flag !== false;
