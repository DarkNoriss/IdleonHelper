/**
 * How the words and pictures of the Alchemy screen look to `readSlots`: the
 * hash of the bright pixels (V 200 and up) round a point, for a piece of the
 * size named beside each. All worked out from the game's own font pictures and
 * pictures, and the ones the Frames of #654 show agree with them.
 *
 * A word that the game changes no longer reads, and is then "cannot tell".
 */

/** The title of a panel, 300 x 20, round 171, 22 of its corner. */
export const TITLES = {
  cauldrons: [732595041, -567327458, 1452522821, -1931404138],
  liquids: [-1242459073, -1727974363, 470912594, -989546244],
  bargainTag: 818189203,
  /** In the order of `VIALS`. */
  vials: [
    886867053, 187206836, 774303502, -1234588801, -231325372, 295905448,
    1428320400, 557872823, 892941174, 866319931, 1436206211, -162445360,
    277253241, -870567515, 1663105688, 1126310421, 2067647786, 38884376,
    -138926572, -718486182, -1365288410, 343100302, -1198561007, 661822994,
    -1404753207, 1854200704, 844906602, 1425930921, 1489149299, -1618392134,
    1867053260, 1857522733, -1108373475, 91552956, 1126597834, -1139441980,
    995066909, 1244373425, -1002019314, 847067363, -424653000, -2074634779,
    -773689221, 1433755607, -69333541, 1490088474, -559508289, 750303745,
    -890722614, -508168493, 1647022112, -274332513, -2051388219, 717191431,
    2080867322, 2128569557, -1120810806, 1020158412, -837932640, -1975574172,
    1045712840, -133535445, 44154638, 838235065, 1744314964, -1475267260,
    1780088666, -886807887, 542054223, -312918350, -1516102903, -843916994,
    1761474970, 1380596392, 1518559130, -1951950619, 528594280, -822558259,
    -1004688735, -605624323, 1845310985, 1965567513, -559136378, 1355110652,
    -1296155783, 1947494175, -797953208,
  ],
};

/** "MAX LV" in place of a price, 52 x 12. */
export const MAX_LEVEL = -1877394302;

/** The "25% off!" of "Next upgrade is 25% off!", 44 x 12. The game knows no
 *  others: a tag takes a quarter off, and 90% is the most. */
export const PERCENT_OFF: readonly (readonly [
  percent: number,
  mask: number,
])[] = [
  [0, -1329285330],
  [25, -1470042847],
  [43.8, 826605978],
  [57.8, -1704370129],
  [68.4, 1623564978],
  [76.3, 1957700319],
  [82.2, 1051533693],
  [86.7, 1632951934],
  [90, -383833262],
];

/** The shelf arrows of the liquid shop, on shelf 1 and on shelf 2: 12 x 8 of
 *  each. A lit one is known by its pixels of V 200 and up; a dark one has none
 *  of those and is known by V 90 and up. */
export const SHELF_ARROWS = {
  left: [845067882, 1678565316],
  right: [52166156, -241878149],
};

/** "PAGE 1" to "PAGE 4" under the characters, 64 x 12. */
export const CHARACTER_PAGES = [-11401320, 925445933, -1806767374, 1625801652];

/** "SIGIL 1" to "SIGIL 24", 80 x 14. */
export const SIGIL_POSTS = [
  -2001097758, 801586570, -1661488794, -1332169852, 887259912, 422913500,
  -550396726, 628475580, -1920079306, 1046777328, -917816984, 460883040,
  -685662426, -1407346648, 1673021452, -157287050, 1588264258, -665663872,
  -404905270, 1096010025, 351022952, -1884854117, -792080201, -1455173189,
];

/** The same in red with a mark behind it: without lab bonus 12. Game code. */
export const SIGIL_POSTS_OFF = [
  659066247, 1261762555, -607430417, -1873117153, 117305183, -754616519,
  -1058802509, 918317493, -1470954053, -676519865, -200752709, 37663859,
  -234324287, 1726397549, 1931510913, -1077815495, 69619185, 774785999,
  -707781351, -584562324, -726850029, -1458580706, -1570651406, -221647068,
];

/** The picture beside a character's Alchemy level, 24 x 20. */
export const LEVEL_PICTURE = 981430838;

/** The picture after what a character makes an hour, 16 x 10. Those of three
 *  cauldrons differ by the colour at the point only. */
export const POST_PICTURES = {
  cauldrons: [
    { mask: -493333795, hue: 17 },
    { mask: -493333795, hue: 70 },
    { mask: -1688928342, hue: 144 },
    { mask: -493333795, hue: 24 },
  ],
  liquids: [1203333665, -946717453, -222261643, -1726959750],
  nobody: 128561711,
};

/** What Pay 2 Win says when nothing is picked. */
export const NOTHING_PICKED = {
  /** "Tap on a cauldron to see its Upgrades.", 200 x 14 of it. */
  cauldron: -1265109346,
  /** "Tap a liquid to see its Upgrades.", 180 x 14 of it. */
  liquid: -2054058895,
  /** "Tap a sigil for more info!", 66 x 14 of it: what the loot log leaves. */
  sigil: 1636258412,
  /** The same before the first Sigil is found, "Tap the sigil in the left
   *  corner...". Game code. */
  firstSigil: -1123196585,
};

/** What stands there without lab bonus 12, picked or not found: "WARNING!
 *  YOU'RE DISCONNECT AT THE LAB..." and "Unlock sigils in World 4 Nebula...",
 *  66 x 14 of each. Game code. */
export const NO_LAB_BONUS = [-1157959126, -1797350235];

/** The four liquid cauldrons on Pay 2 Win, 24 x 12. */
export const LIQUID_JARS = [-53771170, -277605746, -1495396376, -787109307];

/** The coins from the lowest up: the upper part, 24 x 12, with the colour at
 *  its point, and the piece under a first digit, 8 x 12. */
export const COINS: readonly (readonly [
  top: number,
  under: number,
  h: number,
  s: number,
  v: number,
])[] = [
  [661349928, -898517435, 14, 165, 247],
  [715547461, -1281869559, 94, 30, 202],
  [661349928, -898517435, 20, 165, 247],
  [661349928, -898517435, 98, 113, 255],
  [661349928, -898517435, 157, 27, 255],
  [766825811, 114837572, 0, 0, 255],
  [1353839036, 379052938, 37, 40, 245],
  [1990708184, -868197257, 40, 48, 255],
  [613132298, 1383871788, 26, 48, 255],
  [-1144152280, 396734785, 109, 33, 255],
  [1043570548, -133917446, 0, 0, 255],
  [-1691238385, -48719154, 0, 0, 255],
  [-519550015, -1531404612, 0, 0, 255],
  [1955251264, -1679155707, 150, 23, 255],
  [1356713091, -1180051213, 28, 110, 255],
  [-719599643, -1207395764, 146, 25, 255],
  [-1721859456, 73994764, 29, 26, 250],
  [-2002972641, 271111174, 0, 0, 255],
  [1785234605, 1064738396, 32, 52, 255],
  [-941988552, -888016191, 92, 86, 255],
  [358312601, -1471030939, 33, 46, 255],
  [1145560587, -1728922620, 20, 119, 255],
  [-488153278, -1341996133, 37, 95, 255],
  [1069458443, 482377929, 96, 69, 255],
  [1333967590, 472971865, 30, 2, 255],
  [-1897602434, -1125167886, 22, 80, 255],
  [-1788068945, 862982206, 87, 28, 255],
  [-780135359, -1125167886, 31, 48, 255],
  [655435094, 1967857186, 151, 81, 255],
  [-681844096, 174772437, 138, 5, 255],
];
