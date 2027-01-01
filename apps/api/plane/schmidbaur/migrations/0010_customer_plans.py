# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models

# Done by the database itself, so that a version of the app without these can still delete what they belong to
FOREIGN_KEYS = """
ALTER TABLE schmidbaur_document_settings ADD CONSTRAINT schmidbaur_document_settings_workspace_fk
FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_customer_plans ADD CONSTRAINT schmidbaur_customer_plans_project_fk
FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_customer_plans ADD CONSTRAINT schmidbaur_customer_plans_created_by_fk
FOREIGN KEY (created_by_id) REFERENCES users (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
"""


class Migration(migrations.Migration):

    dependencies = [
        ('db', '0132_merge_plane_1_5_3'),
        ('schmidbaur', '0009_external_work'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='DocumentSettings',
            fields=[
                ('workspace', models.OneToOneField(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name='document_settings', serialize=False, to='db.workspace')),
                ('company_line', models.CharField(blank=True, max_length=300)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'db_table': 'schmidbaur_document_settings',
            },
        ),
        migrations.CreateModel(
            name='CustomerPlan',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('number', models.PositiveIntegerField()),
                ('document_id', models.CharField(max_length=60)),
                ('reason', models.CharField(blank=True, max_length=300)),
                ('options', models.JSONField()),
                ('content', models.JSONField()),
                ('changes', models.JSONField(default=list)),
                ('pdf', models.BinaryField()),
                ('checksum', models.CharField(max_length=64)),
                ('created_by_name', models.CharField(max_length=255)),
                ('created_at', models.DateTimeField()),
                ('created_by', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('project', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='customer_plans', to='db.project')),
            ],
            options={
                'db_table': 'schmidbaur_customer_plans',
                'ordering': ('-number',),
                'constraints': [models.UniqueConstraint(fields=('project', 'number'), name='schmidbaur_customer_plan_unique')],
            },
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
    ]
