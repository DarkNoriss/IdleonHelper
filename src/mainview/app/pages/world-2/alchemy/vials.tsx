// Vial levels: the closest first, with what they take and what is kept.
import { useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { TermSelect } from "@/components/terminal/term-select";
import { notateNumber } from "@/lib/notateNumber";
import { itemName } from "@/shared/alchemy/item-names";
import type { Kept } from "@/shared/alchemy/materials";
import {
  type AlchemySettings,
  isKept,
  KEEPABLE_ITEMS,
} from "@/shared/alchemy/settings";
import type { VialRow } from "./jobs-glance";
import { Cell, Heading, NumberInput, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  liquidsText,
  materialText,
  notPlanned,
  type RowText,
  shareText,
  UNKNOWN,
} from "./words";

const FIRST = 12;
const NAMED = 3;
const FIRST_KEPT = 1000;

const STOPS: Record<NonNullable<VialRow["stops"]>, string> = {
  tooLittleMaterial: "too little of its item",
  stackNotCounted:
    "open the storage once, so that the game counts the stack first",
  unknown: "the Save does not say enough",
  tooLittleLiquid: "too little liquid",
  skipped: "skipped by you",
};

const heldShare = ({ share }: VialRow): string =>
  share === null ? UNKNOWN : shareText(share);

export const vialsText = (state: DayState): RowText => {
  if (state.kind !== "ready") {
    return idle(notPlanned(state));
  }
  const { because, rows } = state.day.vials;
  switch (because) {
    case "allHighest":
      return idle("every Vial found is at 13");
    case "noneFound":
      return idle("no Vial is found yet");
    case "levelsUnread":
      return idle("the Save does not say the level of every Vial");
    case "notPayable": {
      const closest = rows.find(({ stops }) => stops !== "skipped");
      return idle(
        closest
          ? closest.share === null
            ? "none to buy: the Save does not say enough of their items"
            : `none to buy; closest is ${closest.name}, with ${heldShare(closest)} of its ${itemName(closest.item)}`
          : "none to buy: every Vial left is skipped by you"
      );
    }
    case null: {
      const bought = rows.filter(({ level, to }) => to > level);
      const levels = bought.reduce((sum, { level, to }) => sum + to - level, 0);
      const rest = bought.length - NAMED;
      return {
        now: `${count(levels, "level")} for ${count(bought.length, "Vial")}`,
        more: joined([
          ...bought
            .slice(0, NAMED)
            .map(({ name, level, to }) => `${name} ${level} → ${to}`),
          rest > 0 ? `${rest} more` : "",
        ]),
        isIdle: false,
      };
    }
    default:
      return because satisfies never;
  }
};

const standText = ({ level, to, stops }: VialRow): string =>
  joined(
    [
      to > level ? `${count(to - level, "level")} to buy` : "",
      stops === null ? "" : STOPS[stops],
    ],
    ", then: "
  );

export const VialTable = ({
  rows,
  skipped,
  onSkip,
  showAll = false,
}: {
  rows: readonly VialRow[];
  /** By the place in `VIALS`. */
  skipped: readonly number[];
  onSkip: (vial: number, skip: boolean) => void;
  showAll?: boolean;
}) => {
  const [all, setAll] = useState(showAll);
  return (
    <section data-part="vials">
      <Heading note="Found and below 13. The one with the largest part of its next level held stands first.">
        Vials
      </Heading>
      <Table
        heads={[
          "Vial",
          "level",
          "held",
          "the next level takes",
          "of it held",
          "how it stands",
          "",
        ]}
      >
        {(all ? rows : rows.slice(0, FIRST)).map((row) => {
          const isSkipped = skipped.includes(row.vial);
          const { material, liquid, liquidAmount } = row.takes;
          return (
            <Row key={row.vial}>
              <Cell>{row.name}</Cell>
              <Cell>
                {row.to > row.level ? `${row.level} → ${row.to}` : row.level}
              </Cell>
              <Cell>
                {row.held === null ? UNKNOWN : notateNumber(row.held)}
              </Cell>
              <Cell>
                {materialText({ item: row.item, amount: material })},{" "}
                {liquidsText([{ liquid, amount: liquidAmount }])}
              </Cell>
              <Cell>{heldShare(row)}</Cell>
              <Cell>{standText(row)}</Cell>
              <Cell>
                <SmBtn
                  aria-label={
                    isSkipped ? `take ${row.name} back in` : `skip ${row.name}`
                  }
                  className="whitespace-nowrap"
                  onClick={() => onSkip(row.vial, !isSkipped)}
                >
                  {isSkipped ? "take back" : "skip"}
                </SmBtn>
              </Cell>
            </Row>
          );
        })}
      </Table>
      {rows.length > FIRST && (
        <SmBtn className="mt-1.5" onClick={() => setAll(!all)}>
          {all ? `show the first ${FIRST}` : `show all ${rows.length}`}
        </SmBtn>
      )}
    </section>
  );
};

const KEEP_OPTIONS = KEEPABLE_ITEMS.map((item) => ({
  value: item,
  label: itemName(item),
})).sort((a, b) => a.label.localeCompare(b.label));

const KeepList = ({
  keep,
  onChange,
}: {
  keep: Kept;
  onChange: (keep: Kept) => void;
}) => {
  const [picked, setPicked] = useState("");
  const [amount, setAmount] = useState(FIRST_KEPT);
  const kept = Object.entries(keep);
  return (
    <section data-part="keep">
      <Heading note="What Vials, Vial attempts and normal upgrades leave of an item. Salts for the next Building level are kept anyway.">
        Amounts to keep
      </Heading>
      {kept.length === 0 ? (
        <div className="text-text-dim">nothing is kept back</div>
      ) : (
        <Table heads={["item", "keep", ""]}>
          {kept.map(([item, one]) => (
            <Row key={item}>
              <Cell>{itemName(item)}</Cell>
              <Cell>
                <NumberInput
                  isValid={isKept}
                  label={`amount of ${itemName(item)} to keep`}
                  onChange={(next) => onChange({ ...keep, [item]: next })}
                  value={one}
                />
              </Cell>
              <Cell>
                <SmBtn
                  aria-label={`keep no ${itemName(item)}`}
                  onClick={() =>
                    onChange(
                      Object.fromEntries(
                        kept.filter(([other]) => other !== item)
                      )
                    )
                  }
                >
                  ×
                </SmBtn>
              </Cell>
            </Row>
          ))}
        </Table>
      )}
      <div className="mt-1.5 flex items-center gap-1.5">
        <TermSelect
          aria-label="item to keep"
          onChange={setPicked}
          options={[
            { value: "", label: "pick an item" },
            ...KEEP_OPTIONS.filter(({ value }) => !(value in keep)),
          ]}
          value={picked}
        />
        <NumberInput
          isValid={isKept}
          label="amount of a new item to keep"
          onChange={setAmount}
          value={amount}
        />
        <SmBtn
          disabled={picked === ""}
          onClick={() => {
            onChange({ ...keep, [picked]: amount });
            setPicked("");
          }}
        >
          keep it
        </SmBtn>
      </div>
    </section>
  );
};

export const VialsDetail = ({
  settings: { keep, skippedVials },
  onSettings,
  state,
}: {
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
}) => {
  const rows = state.kind === "ready" ? state.day.vials.rows : null;
  return (
    <div className="flex flex-col gap-3 text-[10.5px]">
      {rows && rows.length > 0 && (
        <VialTable
          onSkip={(vial, skip) =>
            onSettings({
              skippedVials: skip
                ? [...skippedVials, vial]
                : skippedVials.filter((one) => one !== vial),
            })
          }
          rows={rows}
          skipped={skippedVials}
        />
      )}
      <KeepList keep={keep} onChange={(next) => onSettings({ keep: next })} />
    </div>
  );
};
