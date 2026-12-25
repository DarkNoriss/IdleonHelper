// An app start of its own process, for owner-mark.test.ts: takes the owner mark
// of the folder it is given, says whether it got it, and stays. It keeps no
// reference to the mark: the mark has to outlive a garbage collection.

import { takeOwnerMark } from "../owner-mark";

const mark = takeOwnerMark(process.argv[2]!);
const said = mark.isOwner ? "owner" : mark.because;
setInterval(() => Bun.gc(true), 20);
Bun.gc(true);
console.log(said);
