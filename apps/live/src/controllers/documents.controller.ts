/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Request, Response } from "express";
import type { z } from "zod";
import { Controller, Middleware, Post } from "@plane/decorators";
import { logger } from "@plane/logger";
import { requireSecretKey } from "@/lib/auth-middleware";
import { AppError } from "@/lib/errors";
import { meetingSchema, renderMeeting } from "@/lib/pdf/meeting";
import { projectPlanSchema, renderProjectPlan } from "@/lib/pdf/project-plan";

const sendPdf = async <T>(
  name: string,
  schema: z.ZodType<T>,
  render: (content: T) => Promise<Buffer>,
  req: Request,
  res: Response
) => {
  const content = schema.safeParse(req.body);
  if (!content.success) {
    const fields = content.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).slice(0, 10);
    logger.error(`${name}: the API has sent something that does not fit: ${fields.join("; ")}`);
    res.status(400).json({ error: "The content is not valid", fields });
    return;
  }
  try {
    res.type("application/pdf").send(await render(content.data));
  } catch (error) {
    logger.error(`${name}: the PDF could not be created`, new AppError(error));
    res.status(500).json({ error: "The PDF could not be created" });
  }
};

/** Only the API may call these: it has checked who asks, and it decides what is in the document */
@Controller("/project-plan-pdf")
export class ProjectPlanController {
  @Post("/")
  @Middleware(requireSecretKey)
  async createPdf(req: Request, res: Response) {
    await sendPdf("PROJECT_PLAN", projectPlanSchema, renderProjectPlan, req, res);
  }
}

@Controller("/meeting-pdf")
export class MeetingController {
  @Post("/")
  @Middleware(requireSecretKey)
  async createPdf(req: Request, res: Response) {
    await sendPdf("MEETING", meetingSchema, renderMeeting, req, res);
  }
}
