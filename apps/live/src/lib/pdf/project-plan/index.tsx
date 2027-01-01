/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import sharp from "sharp";
import { logger } from "@plane/logger";
import { ProjectPlanDocument } from "./document";
import { SCHMIDBAUR_LOGO } from "./logo";
import type { TProjectPlan } from "./schema";
import { toPrintable } from "./styles";

export { projectPlanSchema } from "./schema";
export type { TProjectPlan } from "./schema";

/** The renderer only knows PNG and JPEG, and a picture it can not read would stop the whole document */
const toPng = async (logo: string | null) => {
  if (!logo) return null;
  try {
    const picture = await sharp(Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64"))
      .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${picture.toString("base64")}`;
  } catch (error) {
    logger.error("PROJECT_PLAN: the logo of the customer can not be read", error);
    return null;
  }
};

/** All that someone has typed in, with the signs the fonts have */
const clean = <T,>(value: T): T => {
  if (typeof value === "string") return toPrintable(value) as T;
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)])) as T;
  return value;
};

export const renderProjectPlan = async (plan: TProjectPlan): Promise<Buffer> => {
  const logo = await toPng(plan.customer.logo);
  const printable = clean({ ...plan, customer: { ...plan.customer, logo: null } });
  const customer = { ...printable.customer, logo };
  return renderToBuffer(<ProjectPlanDocument plan={{ ...printable, customer }} logo={SCHMIDBAUR_LOGO} />);
};
