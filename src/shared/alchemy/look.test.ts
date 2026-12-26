import { describe, expect, it } from "bun:test";
import { TOO_COARSE } from "./liquid-words";
import { lookAtAlchemy, type LookFacts } from "./look";
import { ALCHEMY_DEFAULTS, wishesOf } from "./settings";
import { account, liquid } from "./testing/account";

const NOW = 1_800_000_000_000;

const look = (
  alchemy: Partial<LookFacts["alchemy"]> = {},
  facts: Partial<LookFacts> = {}
) =>
  lookAtAlchemy({
    alchemy: { ...account(), ...alchemy },
    wishes: wishesOf(ALCHEMY_DEFAULTS),
    prismaOrder: ALCHEMY_DEFAULTS.prismaOrder,
    particleUpgradesADay: 0,
    sigilsCharge: null,
    areSigilsRaised: false,
    leftOut: new Set(),
    coins: { atFirstLook: 0, spent: 0 },
    builtAt: NOW,
    now: NOW,
    ...facts,
  });

describe("what there is to do in each part", () => {
  it("Particle upgrades: locked without Boron, unknown when it does not read", () => {
    expect(look({ boron: 0 }).parts.particles.state).toBe("locked");
    expect(look({ boron: null }).parts.particles.state).toBe("unknown");
    expect(
      look({ boron: 5, particleUpgradesLeft: null }).parts.particles.state
    ).toBe("unknown");
    expect(look({ boron: 5, particleUpgradesLeft: 0 }).parts.particles).toEqual(
      { state: "nothing", why: "none are left today" }
    );
  });

  it("coins that cannot be told keep out Pay 2 Win alone, with the reason", () => {
    expect(look({}, { coins: "the file does not read" }).parts.coins).toEqual({
      state: "unknown",
      why: "the file does not read",
    });
  });

  it("the Sigils: only the fourth tab tells of lab bonus 12", () => {
    expect(look({ sigilsCharge: null }).parts.sigils.state).toBe("todo");
    expect(
      look({ sigilsCharge: null }, { sigilsCharge: false }).parts.sigils.state
    ).toBe("nothing");
  });

  it("liquid that would run over: nothing where no click would show", () => {
    const overflow = (...amounts: number[]) =>
      look(
        { liquids: amounts.map((amount) => liquid({ amount })) },
        { wishes: wishesOf({ ...ALCHEMY_DEFAULTS, poursOverflow: true }) }
      ).parts.overflow;
    expect(overflow(5000, 0, 0, 0)).toEqual({
      state: "nothing",
      why: TOO_COARSE,
    });
    expect(overflow(5000, 500, 0, 0).state).toBe("todo");
  });

  it("every part has a reason", () => {
    for (const { why } of Object.values(look().parts)) {
      expect(why).not.toBe("");
    }
  });
});
