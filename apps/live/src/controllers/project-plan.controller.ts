/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Request, Response } from "express";
import { Controller, Middleware, Post } from "@plane/decorators";
import { logger } from "@plane/logger";
import { requireSecretKey } from "@/lib/auth-middleware";
import { AppError } from "@/lib/errors";
import { projectPlanSchema, renderProjectPlan } from "@/lib/pdf/project-plan";

/** Only the API may call this: it has checked who asks, and it decides what a customer gets to see */
@Controller("/project-plan-pdf")
export class ProjectPlanController {
  @Post("/")
  @Middleware(requireSecretKey)
  async createPdf(req: Request, res: Response) {
    const plan = projectPlanSchema.safeParse(req.body);
    if (!plan.success) {
      const fields = plan.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).slice(0, 10);
      logger.error(`PROJECT_PLAN: the API has sent a plan that does not fit: ${fields.join("; ")}`);
      res.status(400).json({ error: "The plan is not valid", fields });
      return;
    }
    try {
      res.type("application/pdf").send(await renderProjectPlan(plan.data));
    } catch (error) {
      logger.error("PROJECT_PLAN: the PDF could not be created", new AppError(error));
      res.status(500).json({ error: "The PDF could not be created" });
    }
  }
}
