# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models

# Done by the database itself, so that a version of the app without these can still delete what they belong to
FOREIGN_KEYS = """
ALTER TABLE schmidbaur_meetings ADD CONSTRAINT schmidbaur_meetings_workspace_fk
FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meetings ADD CONSTRAINT schmidbaur_meetings_closed_by_fk
FOREIGN KEY (closed_by_id) REFERENCES users (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_projects ADD CONSTRAINT schmidbaur_meeting_projects_meeting_fk
FOREIGN KEY (meeting_id) REFERENCES schmidbaur_meetings (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_projects ADD CONSTRAINT schmidbaur_meeting_projects_project_fk
FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_topics ADD CONSTRAINT schmidbaur_meeting_topics_workspace_fk
FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_topics ADD CONSTRAINT schmidbaur_meeting_topics_project_fk
FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_topics ADD CONSTRAINT schmidbaur_meeting_topics_created_by_fk
FOREIGN KEY (created_by_id) REFERENCES users (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_topics ADD CONSTRAINT schmidbaur_meeting_topics_done_in_fk
FOREIGN KEY (done_in_id) REFERENCES schmidbaur_meetings (id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_decisions ADD CONSTRAINT schmidbaur_meeting_decisions_issue_fk
FOREIGN KEY (issue_id) REFERENCES issues (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE schmidbaur_meeting_decisions ADD CONSTRAINT schmidbaur_meeting_decisions_meeting_fk
FOREIGN KEY (meeting_id) REFERENCES schmidbaur_meetings (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
"""


class Migration(migrations.Migration):

    dependencies = [
        ('db', '0132_merge_plane_1_5_3'),
        ('schmidbaur', '0010_customer_plans'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Meeting',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('number', models.PositiveIntegerField()),
                ('participants', models.CharField(blank=True, max_length=500)),
                ('held_on', models.DateField(blank=True, null=True)),
                ('closed_at', models.DateTimeField(blank=True, null=True)),
                ('closed_by_name', models.CharField(blank=True, max_length=255)),
                ('snapshot', models.JSONField(default=dict)),
                ('content', models.JSONField(default=dict)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('closed_by', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('workspace', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='meetings', to='db.workspace')),
            ],
            options={
                'db_table': 'schmidbaur_meetings',
                'ordering': ('-number',),
            },
        ),
        migrations.CreateModel(
            name='MeetingDecision',
            fields=[
                ('issue', models.OneToOneField(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name='meeting_decision', serialize=False, to='db.issue')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('meeting', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='decisions', to='schmidbaur.meeting')),
            ],
            options={
                'db_table': 'schmidbaur_meeting_decisions',
            },
        ),
        migrations.CreateModel(
            name='MeetingProject',
            fields=[
                ('id', models.BigAutoField(primary_key=True, serialize=False)),
                ('note', models.TextField(blank=True, max_length=4000)),
                ('is_discussed', models.BooleanField(default=False)),
                ('updated_by_name', models.CharField(blank=True, max_length=255)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('meeting', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='projects', to='schmidbaur.meeting')),
                ('project', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='+', to='db.project')),
            ],
            options={
                'db_table': 'schmidbaur_meeting_projects',
            },
        ),
        migrations.CreateModel(
            name='MeetingTopic',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('text', models.CharField(max_length=500)),
                ('created_by_name', models.CharField(max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('created_by', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('done_in', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='topics', to='schmidbaur.meeting')),
                ('project', models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='+', to='db.project')),
                ('workspace', models.ForeignKey(db_constraint=False, on_delete=django.db.models.deletion.CASCADE, related_name='meeting_topics', to='db.workspace')),
            ],
            options={
                'db_table': 'schmidbaur_meeting_topics',
                'ordering': ('created_at',),
            },
        ),
        migrations.AddConstraint(
            model_name='meeting',
            constraint=models.UniqueConstraint(fields=('workspace', 'number'), name='schmidbaur_meeting_number_unique'),
        ),
        migrations.AddConstraint(
            model_name='meeting',
            constraint=models.UniqueConstraint(condition=models.Q(('closed_at__isnull', True)), fields=('workspace',), name='schmidbaur_meeting_one_open'),
        ),
        migrations.AddConstraint(
            model_name='meetingproject',
            constraint=models.UniqueConstraint(fields=('meeting', 'project'), name='schmidbaur_meeting_project_unique'),
        ),
        migrations.RunSQL(sql=FOREIGN_KEYS, reverse_sql=migrations.RunSQL.noop),
    ]
