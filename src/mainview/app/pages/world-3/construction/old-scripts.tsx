// The old trash Script, until the `trash` mode takes its place (#520).
import { Block, BlockActions, RunBtn } from "@/components/terminal";

export const OldScripts = () => (
  <Block
    note="bulk-trashes cogs on the bench below your kept-quality threshold."
    title="cogs.trash"
  >
    <BlockActions>
      <RunBtn
        label="trash cogs"
        scriptId="world3.construction.trashCogs"
        small
      />
    </BlockActions>
  </Block>
);
