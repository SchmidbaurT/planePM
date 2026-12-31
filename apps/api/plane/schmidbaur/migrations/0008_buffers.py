# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.db.models.deletion
from django.db import migrations, models

# Done by the database itself, so that a version of the app without these can still delete what they belong to
FOREIGN_KEYS = """
ALTER TABLE schmidbaur_relation_extensions ADD CONSTRAINT schmidbaur_relation_extensions_relation_fk
FOREIGN KEY (relation_id) REFERENCES issue_relations (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0132_merge_plane_1_5_3"),
        ("schmidbaur", "0007_project_details"),
    ]

    operations = [
        migrations.CreateModel(
            name="RelationExtension",
            fields=[
                (
                    "relation",
                    models.OneToOneField(
                        db_constraint=False,
                        on_delete=django.db.models.deletion.CASCADE,
                        primary_key=True,
                        related_name="extension",
                        serialize=False,
                        to="db.issuerelation",
                    ),
                ),
                ("buffer_days", models.PositiveSmallIntegerField(default=0)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "db_table": "schmidbaur_relation_extensions",
            },
        ),
        migrations.AddField(
            model_name="milestoneextension",
            name="buffer_days",
            field=models.PositiveSmallIntegerField(db_default=0, default=0),
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
    ]
