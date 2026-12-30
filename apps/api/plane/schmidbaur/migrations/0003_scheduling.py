# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from importlib import import_module

import django.db.models.deletion
from django.db import migrations, models


workflow = import_module("plane.db.migrations.0130_blocking_workflow")

FOREIGN_KEYS = """
ALTER TABLE schmidbaur_issue_extensions ADD CONSTRAINT schmidbaur_issue_extensions_state_fk
FOREIGN KEY (state_before_block_id) REFERENCES states (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_project_extensions ADD CONSTRAINT schmidbaur_project_extensions_project_fk
FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_milestone_extensions ADD CONSTRAINT schmidbaur_milestone_extensions_milestone_fk
FOREIGN KEY (milestone_id) REFERENCES project_milestones (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
"""

# A work item goes back to the state it had before it was blocked. Only when that one is gone it goes to
# the release state of the project, as it always did before.
SQL = """
CREATE OR REPLACE FUNCTION schmidbaur_release_state(target uuid, fallback uuid)
RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT coalesce((
        SELECT s.id FROM schmidbaur_issue_extensions e
        JOIN issues i ON i.id = e.issue_id
        JOIN states s ON s.id = e.state_before_block_id AND s.project_id = i.project_id
        WHERE e.issue_id = target AND s.deleted_at IS NULL AND NOT s.is_blocked
          AND s."group" IN ('backlog', 'unstarted', 'started')
    ), fallback)
$$;

CREATE OR REPLACE FUNCTION schmidbaur_remember_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.state_id IS DISTINCT FROM OLD.state_id
        AND EXISTS (SELECT 1 FROM states WHERE id = NEW.state_id AND is_blocked)
        AND EXISTS (SELECT 1 FROM states WHERE id = OLD.state_id AND NOT is_blocked)
    THEN
        INSERT INTO schmidbaur_issue_extensions (issue_id, progress, state_before_block_id, updated_at)
        VALUES (NEW.id, 0, OLD.state_id, clock_timestamp())
        ON CONFLICT (issue_id) DO UPDATE
        SET state_before_block_id = excluded.state_before_block_id, updated_at = excluded.updated_at;
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS schmidbaur_issue_state_before_block ON issues;
CREATE TRIGGER schmidbaur_issue_state_before_block AFTER UPDATE OF state_id ON issues
    FOR EACH ROW EXECUTE FUNCTION schmidbaur_remember_state();
"""

# Same as in 0130_blocking_workflow except for the state a work item is released to
RELEASE_SQL = r"""
CREATE OR REPLACE FUNCTION blocking_reconcile_workspace(wid uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE changed record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('resource-capacity:' || wid::text, 0));
  UPDATE issue_relations r SET deleted_at=clock_timestamp(), updated_at=clock_timestamp()
  WHERE r.workspace_id=wid AND r.relation_type='blocked_by' AND r.deleted_at IS NULL
    AND (NOT EXISTS (SELECT 1 FROM issues b JOIN states s ON s.id=b.state_id JOIN projects p ON p.id=b.project_id
        WHERE b.id=r.related_issue_id AND b.deleted_at IS NULL AND b.archived_at IS NULL
        AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT b.is_draft
        AND s.deleted_at IS NULL AND s."group" NOT IN ('completed','cancelled','triage'))
      OR NOT EXISTS (SELECT 1 FROM issues a JOIN states s ON s.id=a.state_id JOIN projects p ON p.id=a.project_id
        WHERE a.id=r.issue_id AND a.deleted_at IS NULL AND a.archived_at IS NULL
        AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT a.is_draft
        AND s."group" NOT IN ('completed','cancelled','triage')));
  FOR changed IN
    SELECT a.id, a.project_id, a.state_id AS old_state, s.name AS old_name,
      schmidbaur_release_state(a.id, p.blocked_release_state_id) AS next_state
    FROM issues a JOIN states s ON s.id=a.state_id JOIN projects p ON p.id=a.project_id
    JOIN states target ON target.id=p.blocked_release_state_id AND target.project_id=p.id
      AND target."group"='backlog' AND target.deleted_at IS NULL
    WHERE a.workspace_id=wid AND s.is_blocked AND NOT a.blocking_legacy
      AND a.deleted_at IS NULL AND a.archived_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM issue_relations r WHERE r.issue_id=a.id
        AND r.relation_type='blocked_by' AND r.deleted_at IS NULL)
  LOOP
    UPDATE issues SET state_id=changed.next_state, completed_at=NULL, updated_at=clock_timestamp()
    WHERE id=changed.id;
    INSERT INTO issue_activities(id,created_at,updated_at,workspace_id,project_id,issue_id,verb,field,
      old_value,new_value,old_identifier,new_identifier,comment,attachments)
      VALUES(gen_random_uuid(),clock_timestamp(),clock_timestamp(),wid,
        changed.project_id,changed.id,'updated','state',changed.old_name,
        (SELECT name FROM states WHERE id=changed.next_state),changed.old_state,changed.next_state,
        'Automatic blocker release',ARRAY[]::varchar[]);
  END LOOP;
END $$;
"""

# Work items that are blocked right now: the state before is in their history
# The new rows are checked at once, the indexes that Django creates last would otherwise fail
BACKFILL = """
SET CONSTRAINTS ALL IMMEDIATE;
INSERT INTO schmidbaur_issue_extensions (issue_id, progress, state_before_block_id, updated_at)
SELECT DISTINCT ON (i.id) i.id, 0, before.id, clock_timestamp()
FROM issues i
JOIN states blocked ON blocked.id = i.state_id AND blocked.is_blocked
JOIN issue_activities a ON a.issue_id = i.id AND a.field = 'state' AND a.new_identifier = i.state_id
JOIN states before ON before.id = a.old_identifier AND before.project_id = i.project_id AND NOT before.is_blocked
WHERE i.deleted_at IS NULL
ORDER BY i.id, a.created_at DESC
ON CONFLICT (issue_id) DO UPDATE SET state_before_block_id = excluded.state_before_block_id;
SET CONSTRAINTS ALL DEFERRED;
"""

REVERSE_SQL = """
DROP TRIGGER IF EXISTS schmidbaur_issue_state_before_block ON issues;
DROP FUNCTION IF EXISTS schmidbaur_remember_state();
DROP FUNCTION IF EXISTS schmidbaur_release_state(uuid, uuid);
"""


class Migration(migrations.Migration):

    dependencies = [
        ('db', '0132_merge_plane_1_5_3'),
        ('schmidbaur', '0002_phases'),
    ]

    operations = [
        migrations.CreateModel(
            name='MilestoneExtension',
            fields=[
                ('milestone', models.OneToOneField(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name='extension', serialize=False, to='db.projectmilestone')),
                ('kind', models.CharField(choices=[('standard', 'Milestone'), ('delivery', 'Delivery'), ('commissioning', 'Commissioning'), ('visit', 'Customer visit')], default='standard', max_length=20)),
                ('end_date', models.DateField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'db_table': 'schmidbaur_milestone_extensions',
            },
        ),
        migrations.CreateModel(
            name='ProjectExtension',
            fields=[
                ('project', models.OneToOneField(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name='extension', serialize=False, to='db.project')),
                ('date_change', models.CharField(choices=[('ask', 'Show what follows and ask'), ('move', 'Move what follows at once'), ('warn', 'Only warn')], default='ask', max_length=10)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'db_table': 'schmidbaur_project_extensions',
            },
        ),
        migrations.AddField(
            model_name='issueextension',
            name='state_before_block',
            field=models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='db.state'),
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
        migrations.RunSQL(
            sql=SQL + RELEASE_SQL, reverse_sql=workflow.REVERSE_SQL + workflow.BLOCKING_SQL + REVERSE_SQL
        ),
        migrations.RunSQL(sql=BACKFILL, reverse_sql=migrations.RunSQL.noop),
    ]
