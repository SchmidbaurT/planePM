# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


# Deleted by the database itself, so that a version of the app without this table can still delete the rest
FOREIGN_KEYS = """
ALTER TABLE schmidbaur_project_phases ADD CONSTRAINT schmidbaur_project_phases_project_fk
FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_project_phases ADD CONSTRAINT schmidbaur_project_phases_phase_fk
FOREIGN KEY (phase_id) REFERENCES schmidbaur_phases (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_project_phases ADD CONSTRAINT schmidbaur_project_phases_owner_fk
FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
"""


class Migration(migrations.Migration):

    dependencies = [
        ('db', '0132_merge_plane_1_5_3'),
        ('schmidbaur', '0003_scheduling'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ProjectPhase',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('start_date', models.DateField(blank=True, null=True)),
                ('end_date', models.DateField(blank=True, null=True)),
                ('is_needed', models.BooleanField(default=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('owner', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('phase', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='plans', to='schmidbaur.phase')),
                ('project', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='planned_phases', to='db.project')),
            ],
            options={
                'db_table': 'schmidbaur_project_phases',
                'constraints': [models.UniqueConstraint(fields=('project', 'phase'), name='schmidbaur_project_phase_unique')],
            },
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
    ]
