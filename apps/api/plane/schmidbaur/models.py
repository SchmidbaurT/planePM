# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.db.models.functions import Lower


class Phase(models.Model):
    """A stage every project runs through, such as design or painting. Kept once per workspace.

    Not a state: the state says how far a work item is, the phase which part of the project it belongs to.
    """

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    # Created in the migration with ON DELETE CASCADE, see IssueExtension
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="phases", db_constraint=False)
    name = models.CharField(max_length=60)
    short_name = models.CharField(max_length=4)
    color = models.CharField(max_length=7, validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$")])
    sort_order = models.PositiveIntegerField(default=0)
    # Phases that are switched off stay on the work items that have them, but can no longer be chosen
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_phases"
        ordering = ("sort_order", "name")
        constraints = [
            models.UniqueConstraint("workspace", Lower("name"), name="schmidbaur_phase_unique_name"),
            models.UniqueConstraint("workspace", Lower("short_name"), name="schmidbaur_phase_unique_short_name"),
        ]


class IssueExtension(models.Model):
    """Our own values for a work item, kept apart so that Plane updates do not collide with them.

    A work item without a row has the default values, no code may rely on the row being there.
    """

    INTERNAL, EXTERNAL = "internal", "external"

    # The foreign key is created in the migration with ON DELETE CASCADE. That way a version of the
    # app that does not know this table can still delete work items.
    issue = models.OneToOneField(
        "db.Issue", on_delete=models.CASCADE, primary_key=True, related_name="extension", db_constraint=False
    )
    # The value someone entered. What is shown is worked out in schmidbaur_issue_progress().
    progress = models.PositiveSmallIntegerField(default=0, validators=[MinValueValidator(0), MaxValueValidator(100)])
    phase = models.ForeignKey(
        Phase, on_delete=models.SET_NULL, null=True, blank=True, related_name="issues", db_constraint=False
    )
    execution = models.CharField(
        max_length=10,
        choices=[(INTERNAL, "In our own company"), (EXTERNAL, "By a supplier")],
        default=INTERNAL,
        db_default=INTERNAL,
    )
    # Only for external work. They stay when it becomes internal again, so that nothing is lost by accident.
    supplier = models.CharField(max_length=120, blank=True, default="", db_default="")
    order_number = models.CharField(max_length=40, blank=True, default="", db_default="")
    sent_on = models.DateField(null=True, blank=True)
    returns_on = models.DateField(null=True, blank=True)
    # Written by the database when a work item becomes blocked, see schmidbaur_remember_state()
    state_before_block = models.ForeignKey(
        "db.State", on_delete=models.SET_NULL, null=True, blank=True, related_name="+", db_constraint=False
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_issue_extensions"
        verbose_name = "Issue Extension"
        verbose_name_plural = "Issue Extensions"


class Customer(models.Model):
    """A customer of the workspace. Its logo is shown for every project that belongs to it."""

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    # Created in the migration with ON DELETE CASCADE, see IssueExtension
    workspace = models.ForeignKey(
        "db.Workspace", on_delete=models.CASCADE, related_name="customers", db_constraint=False
    )
    name = models.CharField(max_length=120)
    # The number in SAP, kept as text because of leading zeros
    number = models.CharField(max_length=30, blank=True)
    contact_name = models.CharField(max_length=120, blank=True)
    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=60, blank=True)
    note = models.TextField(max_length=2000, blank=True)
    is_active = models.BooleanField(default=True)
    # The browser makes the picture small before it is sent, so it fits in here and is part of every backup
    logo = models.BinaryField(null=True, blank=True)
    logo_type = models.CharField(max_length=20, blank=True)
    # Changes with the picture, so that browsers may keep the old one for good
    logo_version = models.CharField(max_length=12, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_customers"
        ordering = ("name",)
        constraints = [
            models.UniqueConstraint(models.F("workspace"), Lower("name"), name="schmidbaur_customer_name_unique")
        ]


class ProjectExtension(models.Model):
    """Our own settings of a project. A project without a row has the default values."""

    class DateChange(models.TextChoices):
        ASK = "ask", "Show what follows and ask"
        MOVE = "move", "Move what follows at once"
        WARN = "warn", "Only warn"

    class Kind(models.TextChoices):
        CONTAINER = "container", "Container"
        CRANE_CABIN = "crane_cabin", "Crane cabin"
        CABINET = "cabinet", "Control cabinet"
        OTHER = "other", "Other"

    class Corrosion(models.TextChoices):
        C1 = "C1"
        C2 = "C2"
        C3 = "C3"
        C4 = "C4"
        C5 = "C5"
        CX = "CX"

    project = models.OneToOneField(
        "db.Project", on_delete=models.CASCADE, primary_key=True, related_name="extension", db_constraint=False
    )
    # What happens to the work items that depend on one whose dates change
    date_change = models.CharField(max_length=10, choices=DateChange.choices, default=DateChange.ASK)
    # The foreign key is created in the migration with ON DELETE SET NULL
    customer = models.ForeignKey(
        Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name="projects", db_constraint=False
    )
    # Whether the logo of the customer is shown instead of the symbol of the project
    uses_customer_logo = models.BooleanField(default=True, db_default=True)
    # Each of the two companies has a number of its own for the project. Text because of leading zeros and dashes.
    number_switchgear = models.CharField(max_length=40, blank=True, db_default="")
    number_systems = models.CharField(max_length=40, blank=True, db_default="")
    kind = models.CharField(max_length=20, choices=Kind.choices, blank=True, db_default="")
    # Category according to ISO 12944
    corrosion = models.CharField(max_length=2, choices=Corrosion.choices, blank=True, db_default="")
    corrosion_note = models.CharField(max_length=200, blank=True, db_default="")
    # Only the four digits
    color_ral = models.CharField(max_length=4, blank=True, db_default="", validators=[RegexValidator(r"^\d{4}$")])
    color_note = models.CharField(max_length=200, blank=True, db_default="")
    # The approval of the customer. Without a time there is none yet.
    approved_at = models.DateTimeField(null=True, blank=True)
    # The foreign key is created in the migration with ON DELETE SET NULL
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,
    )
    approval_note = models.CharField(max_length=500, blank=True, db_default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_project_extensions"


class ProjectChange(models.Model):
    """Who has changed one of our own details of a project, when, and from what to what."""

    id = models.BigAutoField(primary_key=True)
    # The foreign keys are created in the migration, see IssueExtension
    project = models.ForeignKey(
        "db.Project", on_delete=models.CASCADE, related_name="detail_changes", db_constraint=False
    )
    field = models.CharField(max_length=30)
    before = models.TextField(blank=True)
    after = models.TextField(blank=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+", db_constraint=False
    )
    # Stays when the account is gone
    actor_name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "schmidbaur_project_changes"
        ordering = ("-created_at", "-id")
        indexes = [models.Index(fields=["project", "-created_at"], name="schmidbaur_project_changes_idx")]


class MilestoneExtension(models.Model):
    """What a milestone stands for. A milestone without a row is an ordinary one."""

    class Kind(models.TextChoices):
        STANDARD = "standard", "Milestone"
        DELIVERY = "delivery", "Delivery"
        COMMISSIONING = "commissioning", "Commissioning"
        VISIT = "visit", "Customer visit"

    milestone = models.OneToOneField(
        "db.ProjectMilestone", on_delete=models.CASCADE, primary_key=True, related_name="extension", db_constraint=False
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.STANDARD)
    # Last day when it takes more than one, target_date is the first one
    end_date = models.DateField(null=True, blank=True)
    # Working days that are kept free before a delivery
    buffer_days = models.PositiveSmallIntegerField(default=0, db_default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_milestone_extensions"


class RelationExtension(models.Model):
    """How many working days have to pass between two work items, for paint to dry for example. No row means none."""

    relation = models.OneToOneField(
        "db.IssueRelation", on_delete=models.CASCADE, primary_key=True, related_name="extension", db_constraint=False
    )
    buffer_days = models.PositiveSmallIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_relation_extensions"


class ProjectPhase(models.Model):
    """What a project plans for one of the phases of its workspace.

    A phase without a row is needed and has no dates yet, no code may rely on the row being there.
    """

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    project = models.ForeignKey(
        "db.Project", on_delete=models.CASCADE, related_name="planned_phases", db_constraint=False
    )
    phase = models.ForeignKey(Phase, on_delete=models.CASCADE, related_name="plans", db_constraint=False)
    # The agreed period. The dates of the work items show what has become of it.
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,
    )
    is_needed = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_project_phases"
        constraints = [models.UniqueConstraint(fields=["project", "phase"], name="schmidbaur_project_phase_unique")]


class WorkCalendar(models.Model):
    """Which public holidays a workspace does not observe. Without a row all of them are days off."""

    # Created in the migration with ON DELETE CASCADE, see IssueExtension
    workspace = models.OneToOneField(
        "db.Workspace", on_delete=models.CASCADE, primary_key=True, related_name="work_calendar", db_constraint=False
    )
    ignored_holidays = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_work_calendars"


class CalendarEntry(models.Model):
    """A period of the workspace's own, such as a company vacation."""

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    # Created in the migration with ON DELETE CASCADE, see IssueExtension
    workspace = models.ForeignKey(
        "db.Workspace", on_delete=models.CASCADE, related_name="calendar_entries", db_constraint=False
    )
    name = models.CharField(max_length=60)
    start_date = models.DateField()
    end_date = models.DateField()
    # Only shown as a hint unless this is set, as some people do work during a company vacation
    is_day_off = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_calendar_entries"
        ordering = ("start_date", "end_date", "name")


class DocumentSettings(models.Model):
    """What all documents of a workspace have in common. A workspace without a row has none of it."""

    workspace = models.OneToOneField(
        "db.Workspace",
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="document_settings",
        db_constraint=False,
    )
    # At the bottom of every page: the company, its address and how to reach it
    company_line = models.CharField(max_length=300, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_document_settings"


class CustomerPlan(models.Model):
    """A schedule as it was given to the customer. It is never changed afterwards, a new one gets the next revision."""

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    project = models.ForeignKey(
        "db.Project", on_delete=models.CASCADE, related_name="customer_plans", db_constraint=False
    )
    # 1 is revision A
    number = models.PositiveIntegerField()
    document_id = models.CharField(max_length=60)
    reason = models.CharField(max_length=300, blank=True)
    # What was chosen for it, the next one begins with the same
    options = models.JSONField()
    # The dates it shows, to tell what has changed in the next one
    content = models.JSONField()
    changes = models.JSONField(default=list)
    pdf = models.BinaryField()
    checksum = models.CharField(max_length=64)
    # The foreign key is created in the migration with ON DELETE SET NULL, the name stays
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,
    )
    created_by_name = models.CharField(max_length=255)
    created_at = models.DateTimeField()

    class Meta:
        db_table = "schmidbaur_customer_plans"
        ordering = ("-number",)
        constraints = [models.UniqueConstraint(fields=["project", "number"], name="schmidbaur_customer_plan_unique")]


class Meeting(models.Model):
    """The weekly meeting about all projects. There is at most one that is not closed yet, and it is the next one."""

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    workspace = models.ForeignKey(
        "db.Workspace", on_delete=models.CASCADE, related_name="meetings", db_constraint=False
    )
    number = models.PositiveIntegerField()
    participants = models.CharField(max_length=500, blank=True)
    # Both are set when it is closed
    held_on = models.DateField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,
    )
    closed_by_name = models.CharField(max_length=255, blank=True)
    # The dates and the progress of all projects by then, to tell in the next one what has changed
    snapshot = models.JSONField(default=dict)
    # What was on the screen, as the minutes
    content = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "schmidbaur_meetings"
        ordering = ("-number",)
        constraints = [
            models.UniqueConstraint(fields=["workspace", "number"], name="schmidbaur_meeting_number_unique"),
            models.UniqueConstraint(
                fields=["workspace"], condition=models.Q(closed_at__isnull=True), name="schmidbaur_meeting_one_open"
            ),
        ]


class MeetingProject(models.Model):
    """What was written down about a project in one meeting, and whether it had its turn"""

    id = models.BigAutoField(primary_key=True)
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="projects", db_constraint=False)
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="+", db_constraint=False)
    note = models.TextField(max_length=4000, blank=True)
    is_discussed = models.BooleanField(default=False)
    updated_by_name = models.CharField(max_length=255, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_meeting_projects"
        constraints = [models.UniqueConstraint(fields=["meeting", "project"], name="schmidbaur_meeting_project_unique")]


class MeetingTopic(models.Model):
    """Something to talk about, entered at any time before. It comes up in every meeting until it is ticked off."""

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    workspace = models.ForeignKey(
        "db.Workspace", on_delete=models.CASCADE, related_name="meeting_topics", db_constraint=False
    )
    # Without one it is about the company as a whole
    project = models.ForeignKey(
        "db.Project", on_delete=models.CASCADE, null=True, blank=True, related_name="+", db_constraint=False
    )
    text = models.CharField(max_length=500)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        db_constraint=False,
    )
    created_by_name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    # The meeting in which it was settled
    done_in = models.ForeignKey(
        Meeting, on_delete=models.SET_NULL, null=True, blank=True, related_name="topics", db_constraint=False
    )

    class Meta:
        db_table = "schmidbaur_meeting_topics"
        ordering = ("created_at",)


class MeetingDecision(models.Model):
    """A task that was decided in a meeting. Everything else about it is in the task itself."""

    issue = models.OneToOneField(
        "db.Issue", on_delete=models.CASCADE, primary_key=True, related_name="meeting_decision", db_constraint=False
    )
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="decisions", db_constraint=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "schmidbaur_meeting_decisions"
