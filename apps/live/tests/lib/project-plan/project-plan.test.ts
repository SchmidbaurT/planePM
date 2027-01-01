/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { PDFParse } from "pdf-parse";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerController } from "@plane/decorators";
import { getSamplePlan } from "./sample";

vi.mock("@/env", () => ({ env: { LIVE_SERVER_SECRET_KEY: "secret" } }));
const { ProjectPlanController } = await import("@/controllers/project-plan.controller");

let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  const router = express.Router();
  registerController(router, ProjectPlanController);
  app.use("/live", router);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/live/project-plan-pdf/`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const post = (body: unknown, secret = "secret") =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "live-server-secret-key": secret },
    body: JSON.stringify(body),
  });

const read = async (body: unknown) => {
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/pdf");
  const parser = new PDFParse(new Uint8Array(await response.arrayBuffer()));
  const { pages } = await parser.getText();
  await parser.destroy();
  return pages.map(({ text }) => text.replace(/\s+/g, " "));
};

describe("the plan for the customer", () => {
  it("has the delivery date, the phases and the changes", async () => {
    const pages = await read(getSamplePlan());
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain("18.03.2027");
    expect(pages[0]).toContain("KW 11");
    expect(pages[0]).toContain("RAL 7035");
    expect(pages[1]).toContain("Oberfläche");
    expect(pages[2]).toContain("Liefertermin: 11.03.2027, jetzt 18.03.2027");
    pages.forEach((page, index) => {
      expect(page).toContain("TP-P00-000001");
      expect(page).toContain(`Seite ${index + 1} von 3`);
      expect(page).not.toContain("Entwurf");
    });
  });

  it("puts 210 tasks on several pages, each with the dates on top", async () => {
    const pages = await read(getSamplePlan(30));
    const schedule = pages.filter((page) => page.includes("Bezeichnung"));
    expect(schedule.length).toBeGreaterThan(4);
    for (const page of schedule) expect(page).toContain("Liefertermin 18.03.");
    for (const number of ["1.1", "4.17", "7.30"])
      expect(schedule.filter((page) => page.split(" ").includes(number))).toHaveLength(1);
  });

  it("says on every page that it is a draft", async () => {
    const pages = await read(getSamplePlan(0, { revision: null, language: "en", page_size: "A3" }));
    for (const page of pages) expect(page).toContain("Draft");
    expect(pages[0]).toContain("Next dates");
    expect(pages[0]).toContain("18/03/2027");
  });

  it("leaves the progress out if it is not wanted", async () => {
    const plan = getSamplePlan();
    const pages = await read({ ...plan, options: { ...plan.options, shows_progress: false } });
    expect(pages.join(" ")).not.toContain("%");
  });

  it("works for a project that has nothing planned yet", async () => {
    const empty = { phases: [], tasks: [], milestones: [], revisions: [] };
    const pages = await read({ ...getSamplePlan(), ...empty });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("Zurzeit stehen keine weiteren Termine fest.");
  });

  it("takes logos in WebP, and goes on without one that can not be read", async () => {
    const webp = await sharp({ create: { width: 300, height: 90, channels: 4, background: "#136b5b" } })
      .webp()
      .toBuffer();
    const logos = [`data:image/webp;base64,${webp.toString("base64")}`, "data:image/png;base64,AAAA"];
    const files = await Promise.all(
      logos.map((logo) => read({ ...getSamplePlan(), customer: { name: "Łódź & Söhne", logo } }))
    );
    for (const pages of files) expect(pages).toHaveLength(3);
  });

  it("only prints signs the fonts have", async () => {
    const plan = getSamplePlan();
    const name = "Ž-Blech 😀 ≤ 5 Ω → Кабина 中";
    const pages = await read({ ...plan, project: { ...plan.project, name } });
    expect(pages[0]).toContain("Ž-Blech <= 5 Ω -> Кабина");
  });

  it("refuses whatever it does not know, so that nothing internal slips in", async () => {
    const plan = getSamplePlan();
    const response = await post({ ...plan, project: { ...plan.project, approval_note: "intern" } });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("intern");
  });

  it("only answers the API", async () => {
    expect((await post(getSamplePlan(), "wrong")).status).toBe(401);
  });
});
