# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.core.validators
import django.db.models.deletion
import django.db.models.functions.text
import uuid
from django.db import migrations, models


# Deleted by the database itself, so that a version of the app without this table can still delete workspaces
FOREIGN_KEYS = """
ALTER TABLE schmidbaur_phases ADD CONSTRAINT schmidbaur_phases_workspace_fk
FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_issue_extensions ADD CONSTRAINT schmidbaur_issue_extensions_phase_fk
FOREIGN KEY (phase_id) REFERENCES schmidbaur_phases (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
"""


class Migration(migrations.Migration):

    dependencies = [
        ('db', '0132_merge_plane_1_5_3'),
        ('schmidbaur', '0001_issue_progress'),
    ]

    operations = [
        migrations.CreateModel(
            name='Phase',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=60)),
                ('short_name', models.CharField(max_length=4)),
                ('color', models.CharField(max_length=7, validators=[django.core.validators.RegexValidator('^#[0-9A-Fa-f]{6}$')])),
                ('sort_order', models.PositiveIntegerField(default=0)),
                ('is_active', models.BooleanField(default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('workspace', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='phases', to='db.workspace')),
            ],
            options={
                'db_table': 'schmidbaur_phases',
                'ordering': ('sort_order', 'name'),
            },
        ),
        migrations.AddField(
            model_name='issueextension',
            name='phase',
            field=models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='issues', to='schmidbaur.phase'),
        ),
        migrations.AddConstraint(
            model_name='phase',
            constraint=models.UniqueConstraint(models.F('workspace'), django.db.models.functions.text.Lower('name'), name='schmidbaur_phase_unique_name'),
        ),
        migrations.AddConstraint(
            model_name='phase',
            constraint=models.UniqueConstraint(models.F('workspace'), django.db.models.functions.text.Lower('short_name'), name='schmidbaur_phase_unique_short_name'),
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
    ]
