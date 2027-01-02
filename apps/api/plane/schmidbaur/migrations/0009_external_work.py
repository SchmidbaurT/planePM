# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('schmidbaur', '0008_buffers'),
    ]

    operations = [
        migrations.AddField(
            model_name='issueextension',
            name='execution',
            field=models.CharField(choices=[('internal', 'In our own company'), ('external', 'By a supplier')], db_default='internal', default='internal', max_length=10),
        ),
        migrations.AddField(
            model_name='issueextension',
            name='order_number',
            field=models.CharField(blank=True, db_default='', default='', max_length=40),
        ),
        migrations.AddField(
            model_name='issueextension',
            name='returns_on',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='issueextension',
            name='sent_on',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='issueextension',
            name='supplier',
            field=models.CharField(blank=True, db_default='', default='', max_length=120),
        ),
    ]
