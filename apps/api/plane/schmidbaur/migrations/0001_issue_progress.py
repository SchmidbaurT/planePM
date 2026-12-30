# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.core.validators
import django.db.models.deletion
from django.db import migrations, models

# Progress is worked out in the database: lists can show, sort and filter it in one query, and no way
# of changing a work item can leave an outdated value behind.
SQL = """
CREATE OR REPLACE FUNCTION schmidbaur_progress_weight(start_date date, target_date date)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    -- Calendar days, first and last day included. Without both dates a work item counts as one day.
    SELECT CASE WHEN target_date >= start_date THEN target_date - start_date + 1 ELSE 1 END
$$;

CREATE OR REPLACE FUNCTION schmidbaur_issue_progress(target uuid, level integer DEFAULT 0)
RETURNS numeric LANGUAGE plpgsql STABLE AS $$
DECLARE
    result numeric;
BEGIN
    PERFORM 1 FROM issues i JOIN states s ON s.id = i.state_id WHERE i.id = target AND s."group" = 'completed';
    IF FOUND THEN
        RETURN 100;
    END IF;
    -- The limit only stops work items that are, through an error, their own parent.
    IF level < 20 THEN
        SELECT sum(part.weight * schmidbaur_issue_progress(part.id, level + 1)) / sum(part.weight) INTO result
        FROM (
            SELECT i.id, schmidbaur_progress_weight(i.start_date, i.target_date) AS weight
            FROM issues i LEFT JOIN states s ON s.id = i.state_id
            WHERE i.parent_id = target AND i.deleted_at IS NULL AND NOT i.is_draft
              AND coalesce(s."group", '') NOT IN ('cancelled', 'triage')
        ) part;
        IF result IS NOT NULL THEN
            RETURN result;
        END IF;
    END IF;
    SELECT progress INTO result FROM schmidbaur_issue_extensions WHERE issue_id = target;
    RETURN coalesce(result, 0);
END;
$$;

CREATE OR REPLACE FUNCTION schmidbaur_progress_percent(value numeric)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    -- 100 is shown only when everything is done, 0 only when nothing has been started.
    SELECT CASE WHEN value <= 0 THEN 0 WHEN value >= 100 THEN 100
                ELSE least(99, greatest(1, round(value)))::integer END
$$;

CREATE OR REPLACE FUNCTION schmidbaur_issue_progress_percent(target uuid)
RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT schmidbaur_progress_percent(schmidbaur_issue_progress(target))
$$;
"""

FOREIGN_KEY = """
ALTER TABLE schmidbaur_issue_extensions ADD CONSTRAINT schmidbaur_issue_extensions_issue_fk
FOREIGN KEY (issue_id) REFERENCES issues (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
"""

REVERSE_SQL = """
DROP FUNCTION IF EXISTS schmidbaur_issue_progress_percent(uuid);
DROP FUNCTION IF EXISTS schmidbaur_progress_percent(numeric);
DROP FUNCTION IF EXISTS schmidbaur_issue_progress(uuid, integer);
DROP FUNCTION IF EXISTS schmidbaur_progress_weight(date, date);
"""


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ("db", "0132_merge_plane_1_5_3"),
    ]

    operations = [
        migrations.CreateModel(
            name="IssueExtension",
            fields=[
                (
                    "issue",
                    models.OneToOneField(
                        db_constraint=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        primary_key=True,
                        related_name="extension",
                        serialize=False,
                        to="db.issue",
                    ),
                ),
                (
                    "progress",
                    models.PositiveSmallIntegerField(
                        default=0,
                        validators=[
                            django.core.validators.MinValueValidator(0),
                            django.core.validators.MaxValueValidator(100),
                        ],
                    ),
                ),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "Issue Extension",
                "verbose_name_plural": "Issue Extensions",
                "db_table": "schmidbaur_issue_extensions",
            },
        ),
        migrations.RunSQL(sql=FOREIGN_KEY, reverse_sql=migrations.RunSQL.noop),
        migrations.RunSQL(sql=SQL, reverse_sql=REVERSE_SQL),
    ]
