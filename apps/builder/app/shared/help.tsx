import { ContentIcon } from "@webstudio-is/icons";

import type { ReactNode } from "react";

// Webstudio's own social accounts are not linked from Sapienic Studio.
export const socialLinks: readonly {
  label: string;
  url: string;
  icon: ReactNode;
}[] = [];

/**
 * Sapienic Studio is a modified version of Webstudio, licensed under the GNU
 * AGPL v3 or later. "Source code" offers every user the Corresponding Source
 * (AGPL section 13): keep it in this menu, visible, whatever else changes.
 */
export const sourceCodeUrl =
  "https://github.com/BostonJacobspunt/sapienic-site-editor";

export const help = [
  {
    label: "Editor docs (Webstudio)",
    url: "https://docs.webstudio.is/",
    icon: <ContentIcon />,
  },
  {
    label: "Source code",
    url: sourceCodeUrl,
    icon: <ContentIcon />,
  },
  {
    label: "About and licence",
    url: `${sourceCodeUrl}/blob/sapienic-studio/NOTICE.md`,
    icon: <ContentIcon />,
  },
] as const;
