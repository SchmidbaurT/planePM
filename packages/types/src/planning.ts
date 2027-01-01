/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TProjectOverviewLayout = "list" | "dashboard" | "timeline";
export type TPlanningWidget = "metrics" | "timeline" | "projects" | "dependencies" | "people" | "resources";
export type TPlanningColumn = "period" | "progress" | "overdue" | "dependencies" | "resources" | "quality" | "lead";
export type TProjectOverviewPreferences = {
  schema_version?: number;
  default_layout?: TProjectOverviewLayout;
  enabled_widgets?: TPlanningWidget[];
  widget_order?: TPlanningWidget[];
  columns?: TPlanningColumn[];
  sort?: "delivery" | "name" | "-name" | "overdue" | "progress";
  /** The kinds of milestones that timelines show, all of them if it is missing */
  milestone_kinds?: TMilestoneKind[];
  gantt_zoom?: "week" | "month" | "quarter";
  filters?: Record<string, string>;
};
export type TWorkspaceResource = {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  archived_at: string | null;
};
/** What is known about work that a supplier does */
export type TExternalWork = {
  supplier: string;
  order_number: string;
  sent_on: string | null;
  returns_on: string | null;
  /** Work items that are planned to start before it is back */
  too_late_for: { id: string; project_id: string; name: string; start_date: string | null }[];
};
export type TResourceRequirement = { resource_id: string; allocation_percent: number };
export type TResourceOverview = {
  from: string;
  to: string;
  as_of_date: string;
  resources: (TWorkspaceResource & {
    days: { date: string; allocated_percent: number; maintenance: boolean }[];
    today_percent: number | null;
    average_percent: number;
    pending_count: number;
  })[];
};
export type TResourceBlackout = { id: string; start_date: string; target_date: string; reason: string };
export type TResourceAvailability = {
  days: { date: string; allocated_percent: number }[];
  bookings: {
    issue_id?: string;
    project_id?: string;
    name?: string;
    identifier?: string;
    start_date: string;
    target_date: string;
    allocation_percent: number;
  }[];
  blackouts: TResourceBlackout[];
};
export type TPortfolioProject = {
  id: string;
  name: string;
  identifier: string;
  logo_props: Record<string, unknown>;
  project_lead_id: string | null;
  start_date: string | null;
  target_date: string | null;
  total: number;
  completed: number;
  progress: number | null;
  overdue: number;
  dependencies: number;
  dated_issue_count: number;
  undated_issue_count: number;
  partial_dates_count: number;
  invalid_dates_count: number;
  people_overlap: boolean;
  pending_resources: number;
  resource_ids: string[];
  period_source: "none" | "issues" | "modules" | "mixed";
  /** In order of their dates */
  milestones: TPortfolioMilestone[];
  /** In the order of the phases, only those with tasks */
  phases: TPortfolioPhase[];
  /** The first phase with something left to do */
  current_phase_id: string | null;
  next_delivery: TPortfolioMilestone | null;
  health: TProjectHealth;
};
export type TPortfolioPhase = {
  phase_id: string;
  start_date: string | null;
  end_date: string | null;
  progress: number | null;
};
export type TProjectHealth = {
  /** null while there is nothing to judge */
  level: "red" | "yellow" | "green" | "done" | null;
  reasons: (
    | {
        kind: "milestone_overdue" | "milestone_at_risk" | "buffer_used";
        id: string;
        name: string;
        reason: TMilestoneReason | null;
      }
    | {
        kind: "tasks_overdue" | "tasks_conflict" | "tasks_blocked";
        count: number;
        /** Only the first few */
        issues: { id: string; name: string }[];
      }
  )[];
};
/** Working days that are kept free before a delivery */
export type TDeliveryBuffer = {
  days: number;
  start_date: string;
  /** How many of them the open work takes, null when no work items are linked */
  used: number | null;
};
export type TMilestoneKind = "standard" | "delivery" | "commissioning" | "visit";
/** At risk: open and in time, but its work items do not fit any more */
export type TMilestoneState = "open" | "at_risk" | "overdue" | "reached";
export type TMilestoneIssue = {
  id: string;
  name: string;
  identifier: string;
  project_id: string;
  target_date: string | null;
};
export type TMilestoneReason = {
  /** late: ends after the milestone. dependency: starts before what it waits for is done */
  kind: "late" | "dependency";
  issue: TMilestoneIssue;
  days?: number;
  waits_for?: TMilestoneIssue;
};
export type TPortfolioMilestone = {
  id: string;
  project_id: string;
  name: string;
  kind: TMilestoneKind;
  target_date: string;
  /** Last day when it takes more than one */
  end_date: string | null;
  buffer: TDeliveryBuffer | null;
  original_target_date: string;
  completed_at: string | null;
  owner_name: string;
  status: "open" | "overdue" | "reached";
  is_late: boolean;
  state: TMilestoneState;
  /** Only the first few, reason_count is the number of all */
  reasons: TMilestoneReason[];
  reason_count: number;
};
export type TTimelineRelation = {
  id: string;
  relation_type: string;
  source_id: string;
  source_name: string;
  source_project_id: string;
  target_id: string;
  target_name: string;
  target_project_id: string;
  source_date: string | null;
  target_date: string | null;
  /** Working days that have to pass in between */
  buffer_days: number;
  /** Until when the second one has to wait, the same as source_date without a buffer */
  source_date_with_buffer: string | null;
  date_conflict: boolean;
  is_assessable: boolean;
  is_blocking: boolean;
  /** Neither of the two is done or cancelled */
  is_active: boolean;
};

export type TPortfolioTimelineRow = Pick<TPortfolioProject, "id" | "name" | "start_date" | "target_date"> & {
  is_blocked?: boolean;
  project_id?: string;
  parent_id?: string | null;
  progress?: number | null;
};
export type TPortfolioResponse = {
  results: TPortfolioProject[];
  next_cursor: string | null;
  selected_project_count: number;
  generated_at: string;
  as_of_date: string;
  timezone: string;
  from: string;
  to: string;
  metrics: {
    projects: number;
    total: number;
    completed: number;
    progress: number | null;
    overdue_projects: number;
    dependencies: number;
    pending_resources: number;
  };
  dependencies: {
    source_project_id: string;
    target_project_id: string;
    source_issue_id: string;
    target_issue_id: string;
    source_name: string;
    target_name: string;
    source_end: string | null;
    target_start: string | null;
    date_conflict: boolean;
  }[];
  people_overlaps: {
    person_id: string;
    name: string;
    project_ids: string[];
    start_date: string;
    target_date: string;
  }[];
};
export type TPortfolioDetail = {
  results: {
    id: string;
    name: string;
    sequence_id: number;
    start_date: string | null;
    target_date: string | null;
    state__group: string;
    parent_id?: string | null;
    sub_issues_count?: number;
    is_blocked?: boolean;
    phase_id?: string | null;
  }[];
  next_cursor: string | null;
};

export type TCustomerPlanOptions = {
  language: "de" | "en";
  page_size: "A3" | "A4";
  detail: "phases" | "tasks" | "subtasks";
  shows_progress: boolean;
  hidden_phases: string[];
  hidden_milestones: string[];
};

export type TCustomerPlanChange = {
  name: string;
  kind: "date" | "start" | "end" | "added" | "removed";
  before: string | null;
  after: string | null;
};

/** A schedule as it was given to the customer */
export type TCustomerPlan = {
  id: string;
  revision: string;
  document_id: string;
  reason: string;
  changes: TCustomerPlanChange[];
  language: TCustomerPlanOptions["language"];
  created_at: string;
  created_by_name: string;
  file_name: string;
  size: number;
};

export type TCustomerPlanOverview = {
  plans: TCustomerPlan[];
  next_revision: string;
  document_id: string;
  company_line: string;
  /** Those of the last one, or the usual ones */
  options: TCustomerPlanOptions;
  phases: { id: string; name: string; color: string }[];
  milestones: { id: string; name: string; date: string }[];
  /** Since the last one */
  changes: TCustomerPlanChange[];
};

export type TMeetingProblem = {
  kind:
    | "milestone_overdue"
    | "milestone_at_risk"
    | "buffer"
    | "task_blocked"
    | "task_overdue"
    | "decision_overdue"
    | "task_conflict"
    | "external_overdue"
    | "external_too_late";
  /** One of the two */
  issue_id?: string;
  milestone_id?: string;
  name: string;
  people: string[];
  date: string | null;
  /** Since then, and below zero until then */
  days: number | null;
  is_red: boolean;
  phase_id?: string | null;
  supplier?: string;
  follower?: { name: string; date: string | null };
  waits_for?: { name: string; date: string | null };
  buffer?: TDeliveryBuffer;
  reason?: TMilestoneReason | null;
};

export type TMeetingEvent = {
  kind: "milestone" | "task_starts" | "external_returns";
  issue_id?: string;
  milestone_id?: string;
  milestone_kind?: TMilestoneKind;
  name: string;
  date: string;
  end_date?: string | null;
  people: string[];
  phase_id?: string | null;
  supplier?: string;
};

export type TMeetingDecision = {
  issue_id: string;
  name: string;
  people: string[];
  date: string | null;
  is_done: boolean;
  is_overdue: boolean;
  /** Decided in the meeting that is not closed yet */
  is_new: boolean;
  decided_on: string | null;
};

export type TMeetingTopic = {
  id: string;
  project_id: string | null;
  text: string;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  is_done: boolean;
};

export type TMeetingProject = {
  id: string;
  name: string;
  identifier: string;
  customer_name: string;
  project_number: string;
  phase_name: string;
  lead_id: string | null;
  lead_name: string;
  health: TProjectHealth;
  progress: number | null;
  current_phase_id: string | null;
  delivery: { id: string; name: string; date: string; buffer: TDeliveryBuffer | null } | null;
  /** null before the first meeting */
  changes: {
    is_new: boolean;
    dates: TCustomerPlanChange[];
    reached: string[];
    finished: string[];
    progress_before: number | null;
    level_before: TProjectHealth["level"];
  } | null;
  problems: TMeetingProblem[];
  gaps: {
    without_people: { issue_id: string; name: string }[];
    without_dates: { issue_id: string; name: string }[];
    is_delivery_missing: boolean;
  };
  upcoming: TMeetingEvent[];
  decisions: TMeetingDecision[];
  topics: TMeetingTopic[];
  note: string;
  note_by: string;
  is_discussed: boolean;
};

export type TClosedMeeting = {
  id: string;
  number: number;
  held_on: string;
  closed_at: string;
  closed_by_name: string;
  participants: string;
};

export type TMeeting = {
  number: number;
  participants: string;
  today: string;
  last: TClosedMeeting | null;
  projects: TMeetingProject[];
  topics: TMeetingTopic[];
  other_project_count: number;
  /** Only in the minutes of a closed one */
  meeting?: TClosedMeeting;
};
