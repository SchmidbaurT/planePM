/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Text, View } from "@react-pdf/renderer";
import { getFormat, getLabels } from "./labels";
import type { TFormat, TLabels } from "./labels";
import type { TPlanRevision, TProjectPlan } from "./schema";
import { COLOR, styles } from "./styles";

type TChange = TPlanRevision["changes"][number];

const describe = (change: TChange, t: TLabels, format: TFormat) => {
  const day = (value: string | null) => (value ? format.day(value) : "–");
  const label = { start: `, ${t.start}`, end: `, ${t.end}`, date: "", added: "", removed: "" }[change.kind];
  if (change.kind === "added") return `${change.name}: ${t.added}${change.after ? `, ${day(change.after)}` : ""}`;
  if (change.kind === "removed") return `${change.name}: ${t.removed}`;
  return `${change.name}${label}: ${t.moved(day(change.before), day(change.after))}`;
};

/** What has changed from one revision to the next, the latest first */
export function Changes({ plan }: { plan: TProjectPlan }) {
  const { revisions, document } = plan;
  if (revisions.length === 0) return null;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  // A short table stays on one page, a long one needs several
  const isShort = revisions.length + revisions.flatMap(({ changes }) => changes).length <= 15;
  const columns = { revision: 60, date: 82, reason: 220 };
  return (
    <View style={{ marginTop: 18 }} wrap={!isShort}>
      <Text style={styles.heading} minPresenceAhead={60}>
        {t.history}
      </Text>
      <View
        style={{ flexDirection: "row", paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: COLOR.ink }}
        minPresenceAhead={30}
      >
        <Text style={{ ...styles.label, width: columns.revision, paddingLeft: 4 }}>{t.revision}</Text>
        <Text style={{ ...styles.label, width: columns.date }}>{t.as_of}</Text>
        <Text style={{ ...styles.label, width: columns.reason }}>{t.reason}</Text>
        <Text style={{ ...styles.label, flex: 1 }}>{t.changes}</Text>
      </View>
      {revisions.map(({ revision, date, reason, changes }, index) => (
        <View
          key={revision}
          wrap={changes.length > 20}
          style={{
            flexDirection: "row",
            paddingVertical: 5,
            borderBottomWidth: 0.5,
            borderBottomColor: COLOR.line,
            fontSize: 8.5,
          }}
        >
          <Text style={{ width: columns.revision, paddingLeft: 4, fontWeight: 600 }}>{revision}</Text>
          <Text style={{ width: columns.date, fontSize: 8.5 }}>{format.day(date)}</Text>
          <Text style={{ width: columns.reason, paddingRight: 16 }}>{reason}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            {changes.length === 0 && (
              <Text style={{ color: COLOR.text }}>{index === revisions.length - 1 ? t.first_issue : t.no_changes}</Text>
            )}
            {changes.map((change) => (
              <Text key={`${change.kind}-${change.name}`}>{describe(change, t, format)}</Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
