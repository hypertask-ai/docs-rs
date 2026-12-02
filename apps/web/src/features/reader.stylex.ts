import * as stylex from "@stylexjs/stylex";

import { docs } from "./docs-tokens.stylex.js";
import { reader } from "./tokens.stylex.js";

export const readerStyles = stylex.create({
  bounded: {
    marginInline: "auto",
    maxWidth: reader.contentWidth,
    width: "calc(100% - 2rem)",
  },
  header: { marginBlockEnd: reader.spaceSmall },
  shell: {
    display: "block",
    fontFamily: docs.fontSans,
    fontSize: docs.fontSize,
    lineHeight: 1.75,
  },
});
