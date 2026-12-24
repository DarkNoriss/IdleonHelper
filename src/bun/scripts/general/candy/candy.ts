import { always, defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import { useCandy } from "./use-candy";

export default defineScript<[string]>({
  id: "general.candy.run",
  name: "Candy",
  startsOver: always,
  run: ({ token, game, args: [candyType] }) =>
    useCandy({ token, game, candyType, openItems: navigation.ui.toItems }),
});
