/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import type { ReactNode } from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { Dates } from "./dates";
import { Changes } from "./changes";
import { getFormat, getLabels } from "./labels";
import { Schedule } from "./schedule";
import type { TProjectPlan } from "./schema";
import { COLOR, DISPLAY, MARGIN, PADDING, PAGE, styles, SUMMARY_ZOOM } from "./styles";
import { Summary } from "./summary";

const LOGO_SIZE = { width: 124, height: 37 };

/** At the top of every page: on the left what document it is, in the middle what it is about, on the right who made it */
function PageHeader({ plan, logo }: { plan: TProjectPlan; logo: Buffer }) {
  const { document, project } = plan;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  const rows = [
    [t.document, document.id],
    [t.revision, document.revision ?? t.draft],
    [t.as_of, format.day(document.date)],
  ];
  return (
    <View fixed style={styles.header}>
      <View style={{ width: 220 }}>
        {rows.map(([label, value]) => (
          <View key={label} style={{ flexDirection: "row", marginBottom: 2 }}>
            <Text style={{ ...styles.label, width: 52 }}>{label}</Text>
            <Text style={{ fontSize: 8 }}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 12 }}>
        <Text style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 13 }}>{t.title}</Text>
        <Text style={{ color: COLOR.text, marginTop: 3, maxLines: 1, textOverflow: "ellipsis" }}>{project.name}</Text>
      </View>
      <View style={{ width: 220, alignItems: "flex-end" }}>
        {/* oxlint-disable-next-line jsx-a11y/alt-text -- a picture in a PDF has no alt text here */}
        <Image src={logo} style={LOGO_SIZE} />
      </View>
    </View>
  );
}

function PageFooter({ plan }: { plan: TProjectPlan }) {
  const { document } = plan;
  const t = getLabels(document.language);
  const created = `${t.created} ${getFormat(document.language).day(document.date)}, ${document.time} ${t.clock}`.trim();
  return (
    <View fixed style={styles.footer}>
      <Text style={{ flex: 1, paddingRight: 24 }}>{document.company_line}</Text>
      <Text style={{ paddingRight: 24 }}>{`${created} (${document.timezone})`}</Text>
      <Text
        style={{ width: 70, textAlign: "right" }}
        render={({ pageNumber, totalPages }) => t.page(pageNumber, totalPages)}
      />
    </View>
  );
}

/** Across every page, so that nobody takes a draft for the real thing */
function DraftMark({ plan }: { plan: TProjectPlan }) {
  const size = PAGE[plan.document.page_size];
  return (
    <View
      fixed
      style={{
        position: "absolute",
        top: size.height / 2 - 70,
        left: 0,
        width: size.width,
        alignItems: "center",
        opacity: 0.08,
      }}
    >
      <Text style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 130, transform: "rotate(-24deg)" }}>
        {getLabels(plan.document.language).draft}
      </Text>
    </View>
  );
}

export function ProjectPlanDocument({ plan, logo }: { plan: TProjectPlan; logo: Buffer }) {
  const { document, project } = plan;
  const t = getLabels(document.language);
  const size = PAGE[document.page_size];
  const width = size.width - 2 * MARGIN;
  const zoom = SUMMARY_ZOOM[document.page_size];
  const summary = {
    width: width / zoom,
    height: (size.height - PADDING.top - PADDING.bottom) / zoom,
    transform: `scale(${zoom})`,
    transformOrigin: "0 0",
  };
  const page = (key: string, children: ReactNode) => (
    <Page key={key} size={[size.width, size.height]} style={styles.page}>
      <PageHeader plan={plan} logo={logo} />
      {children}
      <PageFooter plan={plan} />
      {document.revision === null && <DraftMark plan={plan} />}
    </Page>
  );
  const hasDates = [plan.phases, plan.milestones, plan.revisions].some((items) => items.length > 0);
  const title = [t.title, project.name, document.revision ? `${t.revision} ${document.revision}` : t.draft].join(", ");
  return (
    <Document title={title} author="Schmidbaur" subject={document.id} language={document.language}>
      {page(
        "summary",
        <View style={summary}>
          <Summary plan={plan} />
        </View>
      )}
      <Schedule plan={plan} width={width} height={size.height - PADDING.top - PADDING.bottom} wrapPage={page} />
      {hasDates &&
        page(
          "dates",
          <Fragment>
            <Dates plan={plan} />
            <Changes plan={plan} />
          </Fragment>
        )}
    </Document>
  );
}
