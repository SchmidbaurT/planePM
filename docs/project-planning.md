# Milestones and work item hierarchy

## Milestones

Open **Milestones** in the project's work item header or timeline. Create a milestone with a name, required date, and one active project member as its responsible person. The description can define the acceptance criterion. No linked task is required: a milestone is an independent project commitment.

The optional task section is collapsed by default. Its paginated search accepts task names, sequence numbers, and project identifiers such as `PROJECT-12`. Results show identifiers, state, and due date. Selected names remain visible when the query changes and can be removed independently. Links provide planning context only; they never automatically complete the milestone. Confirming fulfillment now requires a separate confirmation step.

A milestone is a date-only event, not a task duration. Both project and workspace timelines display a diamond on the shared date scale. Milestones do not change task completion statistics or the task-derived project period.

The responsible person or project lead/admin explicitly confirms fulfillment. Completed linked tasks never confirm a milestone automatically. Confirmation records the actor and timestamp, using the project timezone to determine whether it was late.

The responsible person or project lead/admin may change the required date only with a reason. The original date and change history remain available. Reopening a reached milestone also requires a reason. Reached plans cannot be edited until reopened. Only project leads/admins can delete milestones. Concurrent edits from the UI are checked against the revision last displayed.

Project templates include milestone names, descriptions, relative deadlines, and remapped task links. Fulfillment and source history are reset. The template form offers a responsible person for new milestones, defaulting to the project creator. Copying assignees preserves eligible existing owners; other milestones use the selected responsible person.

### Pages of the milestones

**Milestones** below a project shows its milestones on a time axis with calendar weeks and as a list below it. **Milestones** in the sidebar shows those of all projects the user is a member of, one line for each project, the next delivery at the top. Both only read; dates are changed in the dialog, with its reason and history.

The state of a milestone is worked out by the server whenever the pages are loaded, nothing of it is saved:

- **Reached** and **Overdue** come before anything else. A date that takes several days is overdue after its last one.
- **At risk** means that an open work item linked to the milestone, or one below it, ends later than the milestone, or starts before the work item it waits for is done. The reason is always named. Of a parent and its child only the child is, as the parent just ends with it.
- Everything else is **On schedule**. A milestone without linked work items can never be at risk, the list says so.

## Hierarchy

Lists and spreadsheets show a child only below its visible parent, using the existing expand control. When a parent is excluded by the current filter or has not been loaded, the child remains reachable as a top-level result. Cyclic legacy relationships cannot cause infinite expansion.

Project timelines support expandable tasks and subtasks. Workspace timelines support expandable projects, tasks, and subtasks, with explicit loading of further result pages. Expanding a tree does not change the number of projects.

Calendar and Kanban cards keep their actual date and state placement and expose a parent link. They do not render a second nested copy. Hierarchy changes affect presentation, not task counts, dates, assignees, or resource reservations.

## Project plan

**Project plan** shows a project by its phases, in the order the workspace has set, each with the work items that belong to it. Everything about a phase is derived: its bar runs from the first to the last day of its work items, its progress is weighted by duration, and its state is one of _nothing begun_, _in progress_, _late_, or _completed_. A phase is late when its agreed or planned end has passed, or when it should have begun and has not. Cancelled work items do not count. Work items without a phase follow in a group of their own, so none can be missing. The plan ignores the filters of the lists.

A project can agree on a period and a responsible person for each phase. The agreed period is a thin line below the bar; the deviation of the end is given in working days (see [Work calendar](#work-calendar)). **Record as agreed** takes over the current dates for all phases at once. Phases that a project does without can be left out as long as they contain no work items.

Bars of work items can be moved like in the timeline, with the same question about what follows. The bar of a phase cannot be moved, as it only sums up. Dragging a row to another phase moves the work item and its subtasks there and leaves the dates alone. Guests can look but not change anything.

Agreed periods are part of project templates and are shifted like all other dates; the responsible persons are not copied.

## Project overview

**Project overview** shows all projects a user can see, the next delivery at the top. The bar of a project consists of its phases in their colours, filled as far as the work has come. Where phases overlap, the bar shows the one that has begun last; opening the project shows each phase in a row of its own, and below it its work items.

Next to the name are the current phase, the first project number, and the days until the delivery. The **current phase** is the first one with an open work item, as that is what the others wait for. The traffic light always has a reason, which is its tooltip:

- **Red**: a milestone is overdue, or a delivery is at risk.
- **Yellow**: another milestone is at risk, or work items are overdue, blocked, or start before the work item they wait for is done. Parents are not counted.
- **Green**: none of this. A tick means that everything is done.

Milestones are drawn in the row of their project. **Milestones** in the header of the timelines sets which kinds are shown. The choice is kept per user and also counts for the timeline and the plan of a single project, where the lines for fixed dates always stay. Settings saved before are still valid.

The overview needs the same number of database queries for any number of projects.

## Meeting

**Meeting** in the sidebar is for the weekly meeting about all projects. Members and admins of the workspace can use it, guests can not. Everyone only sees the projects they belong to.

**At a glance** has all projects in one table, the most critical one first, and below it everything that has to be talked about. The traffic lights and what is overdue, blocked or too early come from the project overview. The meeting adds:

- external work that is late or comes back after the next task is to start,
- a buffer of which more than half is used,
- decisions of earlier meetings that are overdue,
- what is missing in the plan: no delivery date, tasks that start within 14 days and nobody is responsible for, tasks without any date.

**Go through the projects** shows one after the other, with what has changed since the last meeting, the next 14 days, topics, decisions, and notes.

- **Topics** can be entered at any time. They come up in every meeting until they are ticked off.
- **Decisions** are tasks of the project with a person and a date. They are marked as decided in a meeting: they do not count for the progress of the project, are not copied into templates, and never appear in the schedule for the customer.
- **Notes** can be written by the project lead before the meeting. They are saved by themselves.

**Close** writes the minutes and keeps the dates and the progress of all projects to compare the next meeting with. The minutes never change afterwards. Nothing that is still open gets lost, it is there again in the next meeting. If it was closed by mistake, the last meeting can be opened again as long as nothing has been written down for the next one.

**PDF** is a handout before the meeting, and the minutes afterwards. It is only meant for the company. Like the schedule for the customer it needs the live server.

Migration `schmidbaur.0011_meetings` adds four tables. Removing it deletes all minutes, topics, and the marks of decisions, but not the tasks themselves.

## Customers

**Customers** in the sidebar lists the customers of the workspace with their SAP number, contact person, logo, and projects. Members edit it, guests only ever get the name and logo of customers whose projects they can see. A customer with projects cannot be deleted, only set to inactive; it stays with its projects then but is not offered for new ones.

A project is assigned to a customer in its settings. From then on the logo of the customer stands for the project wherever the project is shown. The project keeps its own symbol, which returns when the logo is switched off there or the customer is removed. A new logo shows in all projects at once, as it is never copied.

The browser draws every logo anew as a PNG of 512 pixels at the most before it is sent, so an SVG can be chosen but never reaches the server. The server only accepts PNG, JPEG, and WebP up to 500 KB, going by their content. Logos are kept in the database and are part of its backup.

## Project details

A line below the header of **Work items** and **Project plan** shows the customer, the project number of each company, the kind of project, the corrosion protection (categories of ISO 12944), the RAL colour, and whether the customer has approved. All fields are optional. Members edit them in the dialog behind the pencil; the customer, the numbers, and the kind can be entered when a project is created. Everything is kept in the table of this app, not in the one of Plane.

Numbers are texts, so leading zeros stay. Each of the two number fields is unique within the workspace, whatever the case. When a number is taken, the message names the other project only to those who can see it. The search for projects finds numbers and customers as well.

An approval gets its time and person from the server, never from the browser. Taking it back removes both. Every change to the details is kept with its time and person in the history of the dialog, where it cannot be edited.

## Buffers

There are two kinds, both in working days of the work calendar:

- **Between two work items.** A planned order (finish to start, start to start, finish to finish) can have a buffer, for paint to dry for example. It is set at the relation, on the page of a work item or in the overview of the dependencies. The successor may only begin when the buffer has passed. When it is raised, the same question about the work items after it comes up as for any other change of dates. "Blocked by" has no buffer, as it says what is in the way right now.
- **Before a delivery.** A milestone of the kind _delivery_ can keep days free before its date. The timelines show them striped, and shaded as far as the work already takes them. The last day of the open work items that are linked to the delivery, or are below one that is, decides how much is used. Without linked work items nobody can know, and the page says so.

With less than half of it left the buffer is shown in orange, used up in red. A used up buffer makes the traffic light of the project yellow, only a work item that ends after the delivery makes it red. Moving a work item says how much is left when it takes from the buffer.

## Numbers

- Every work item has a number that says where it stands in the project: 1, 2, 3 for the main tasks in the order of their phases, 1.1 and 1.2 for the parts of the first one, 1.2.1 below that.
- The number is shown in front of the ID. Both can be hidden with the displayed properties of a list. Where there is little room, as in the timeline, only the number is shown and the ID is in its tooltip.
- Numbers change when work items are moved, added, deleted or archived, there are never gaps. For something that has to stay the same, like a link or a reference in a letter, the ID is there. It never changes.
- The search finds both: `1.2` finds the work items with this number, `12` those with this number or ID.
- Lists can be sorted by number, 1.10 comes after 1.9.

The numbers are not saved but worked out from the parents, phases and order (`plane/utils/outline_numbers.py`), so nothing can get out of step. `GET /api/workspaces/<slug>/projects/<id>/outline-numbers/` returns those of a project.

## Templates and symbols

- A project can be saved as a template with its plan: phases, work items with their parts, dependencies and buffers, milestones with their kind, resources, which work is external, and the kind of project. Progress, customer, approval, project numbers, suppliers and order numbers are left out, and so is what is blocked at the moment.
- A new project is planned from its start date or backwards from the delivery date. Every work item keeps its duration and its distance to the others in working days of the calendar, so nothing falls on a weekend or a holiday. The delivery stays on the day that was entered.
- Before anything is created the dialog shows the phases and milestones with their new dates, whether the project would have had to start already, and which resources are booked at that time. The resources of the template can be left out.
- The target dates of the phases are those of the new plan, not of the old project.
- Changing or deleting a template changes no project. Templates that were saved before all this can still be used.
- Cycles are switched off in new projects, as before. They can be switched on for each project, and nothing changes where they are in use.
- There are symbols for containers, crane cabins and control cabinets in the list of icons, found by these words. A new project gets the one of its kind until someone chooses another symbol. Where the logo of the customer is shown, the kind is a small symbol next to the name.

`GET /api/workspaces/<slug>/project-templates/<id>/preview/?template_start_date=…` or `?template_delivery_date=…` returns the preview.

## External work

- Every work item is either internal (the default, also for everything from before) or external, which means that a supplier does it. This is set on the page of the work item, in the form for new ones, in the table, or by moving it in a board grouped by execution. It can be filtered, grouped and sorted by.
- For external work the supplier, the order number, the day it is sent and the day it is expected back can be entered. All of them are optional. Suppliers that have been used before are suggested.
- In lists and boards external work shows the name of the supplier, in timelines its bar has thin stripes and a lorry.
- External work does not need the own machines. When a work item with booked resources becomes external, a question comes up whether to release them. If they are kept, the page of the work item says so. Work that is taken back in-house has to be booked again, with the usual check of the capacity.
- When it is expected back later than a dependent work item starts (including the buffer between the two), the page of the work item names the ones that have to wait.
- The details stay when a work item becomes internal again and are back when it goes to a supplier once more.
- The home page has a list of the external work from all projects: overdue is what is past its due date or should have been back.

`GET` and `PATCH /api/workspaces/<slug>/projects/<id>/issues/<id>/external/` read and save the details, `GET /api/workspaces/<slug>/suppliers/` lists the suppliers. `execution` itself is a field of the work item, also in the public API.

## Schedule for the customer

**Customer PDF** in the line with the project details creates a schedule that can be given to the customer. Members and admins of the project can do that, guests can not.

It has a first page with the delivery date, the state of the project and its technical data, the plan as bars with calendar weeks, a list of all dates, and the changes from one revision to the next. The size is A4 or A3, the language German or English. In English only the names of the standard phases and of common milestones are translated, whatever someone has typed in stays as it is.

- **Look at the draft** opens the document with a watermark. Nothing is saved.
- **Release** saves the file as the next revision: A, B, ... Z, AA. It never changes afterwards, whatever happens to the project. Which dates are different from the last revision is found out and written into the document, the reason is entered by hand.
- The next document starts with the options of the last one.
- The dates of a phase come from its tasks, as on the project plan. The agreed period is only used while there are no tasks with dates.
- A task that holds a whole phase and has its name is not listed again below the phase.
- Names of milestones that do not fit above the bars are left out there, ordinary ones first. The list of dates always has all of them.

Everything in the document is named one by one in `plane/utils/customer_plan.py`, and the live server refuses fields it does not know. Notes, buffers, suppliers, order numbers, warnings, the agreed periods next to the current ones and all people except the project lead are never in it. Who released a revision is only shown in the app.

The line at the bottom of every page is the same for the whole workspace. Admins enter it in the same dialog.

The API sends the data to the live server, which draws the pages. In the containers it has to know the address in there: set `LIVE_INTERNAL_URL`, for example `http://live:3000/live`. Without it `LIVE_BASE_URL` is used. Migration `schmidbaur.0010_customer_plans` adds two tables, and existing ones stay as they are. Removing it deletes all released schedules.

## Changing several work items

In the list, the table, and the timeline of a project, and in its cycles, modules, and views, a checkbox appears in front of a work item under the mouse. Shift selects everything in between, the checkbox of a heading the whole group. Only what is loaded and shown is selected; the bar at the bottom always says how many that are. Subtasks belong to the selection only if they are opened and ticked themselves, and leave it when they are folded away.

The bar changes state, phase, assignees, dates, and priority. Each choice is saved at once by the rules for a single work item, for all of them or for none: if one cannot be changed, for example because it is blocked, nothing is changed and the message names it. Up to 500 work items can be changed at a time. What is the same already is not saved again, everything else has its own entry in the history.

**Dates** moves by working days, past weekends and days off, or sets a date. What is done or cancelled keeps its dates. What follows from new dates is worked out and asked about like for a single one, see [When dates change](#when-dates-change).

Every change can be undone for 20 seconds, as long as nobody has changed the same again. The exception is finishing a work item that blocked others: they are released for good, so **Undo** is not offered.

Members and administrators of the project can do this, guests cannot. It does not work across projects, as each has states of its own.

## Pages of the phases

Below **Phases** in the sidebar every active phase has a page of its own with what is still to do in it, from all projects the user is a member of. The pages are derived from the phases, so a new or renamed one shows up by itself and one that is switched off disappears.

The list can be narrowed to what is overdue, to what is worked on this or next week, and to one's own work items, and grouped by project, person, or due week. Everything chosen is part of the address and can be passed on as a link. The timeline shows the same groups; dates are changed there like in every other timeline.

A work item leaves the page when it is done or gets another phase. Parents are left out as long as one of their subtasks is on the page.

## Work calendar

**Settings → Work calendar** shows a year with the public holidays in Bavaria and the periods the workspace has entered itself. Administrators edit it, members can look. It applies to every project.

Holidays are worked out for each year (`plane/utils/work_calendar.py`), nothing has to be entered. Each can be switched off and is an ordinary working day then, for example Assumption Day, which only applies to some towns.

An own period, such as a company vacation, is **only a hint** at first: it is shown on every timeline, in the calendar, on the page of a task that falls into it, and when dates are moved, but planning goes on as usual because some people work during that time. With **Day off for everyone** planning skips it like a public holiday.

Days off count in two places: moving what follows skips them and keeps the length in working days, and the deviation of a phase leaves them out. They never forbid a date that someone enters, and existing dates are not changed when the calendar is. Durations in the lists and the weight of a task for the progress remain calendar days.

## Timeline connections

The **Dependencies** selector offers all scheduling dependencies, those of the row under the mouse, conflicts and blockers only, or none; the choice is kept in the browser. Contextual links and duplicates remain in task details rather than cluttering the timeline.

Scheduling choices use finish-to-start, start-to-start, and finish-to-finish anchors. Finish-to-start is stored as `finish_to_start` with the reverse display `start_after_finish`; existing start-before/finish-before records retain their stored meaning and use clearer labels. Existing manual blocked-by/blocking, related, and duplicate relationships are retained. A future finish-start prerequisite is planned; it becomes an operational blocker when its successor should already start or has started while the prerequisite remains open.

Relationship writes reject self-links, cycles, invisible targets, and silent replacement of a different existing link. The selected tasks remain in the editor after a rejected save. Relationship activities run after commit. Reading/removing legacy links also respects both tasks' visibility.

A line leaves at the end of the predecessor and drops into the start of the successor, behind the bars in between. In a plan that fits together no line runs backwards; planned links are light, finished ones lighter still, conflicts red and blockers dashed. The row under the mouse highlights its own connections. Collapsed tasks project their connections onto the visible parent, several between the same two rows are one line and the worst of them decides its colour.

**Overview** lists all dependencies of the project, conflicts first and in plain words. **Adjust dates** moves what no longer fits. **Only an order** turns a blocker into a finish-to-start relation. A warning sign also appears in lists, on boards, and on the page of the task.

### When dates change

One rule applies to lines, warnings, and moving (`plane/utils/scheduling.py`): a successor starts on the day after its predecessor ends at the earliest, the same day is a conflict. Done and cancelled tasks are never in conflict.

Changing dates in any view first works out what follows. The project setting **When dates change** decides what happens: show it and ask (default), move at once, or only warn. Tasks are only moved to later dates, skip weekends and days off, and keep their length in working days. Subtasks move along with their parent, parents go on covering their subtasks. Tasks that are done, already in progress, or in another project are not moved but reported, and neither are milestones. If a resource would be booked twice, nothing is saved. Everything is saved in one transaction, each moved task gets an entry in its history, and the change can be undone as long as nobody has changed the dates again.

The public API still changes only the dates it is sent.

### Blocked tasks

"Blocked by" is for something that is in the way right now. When the last blocker is gone, the task returns to the state it had before, and to the backlog only if that state no longer exists.

### Delivery and commissioning

A milestone can be a delivery date, a commissioning, or a customer visit; the last two may take several days. Open ones are drawn as a thin line across the timeline, dashed at first and solid during the last 14 days. The project header counts down to the next delivery.

## Home page

The home page starts with what is planned: the own tasks, the projects that need attention with the reasons, all projects with their state, the deliveries, commissionings, and visits of the next 30 days, and the tasks of a phase the user chooses. The widgets of Plane come below. They use the same data as the pages they link to, so the numbers are the same there:

| Widget                                | Same as               |
| ------------------------------------- | --------------------- |
| My tasks                              | Your work             |
| Needs attention, Projects at a glance | Project overview      |
| Next dates                            | Milestones            |
| My phase                              | the page of the phase |

Every user arranges and hides them with **Manage widgets**. For someone who has arranged the home page before, the new widgets come at the top and everything else stays as it was. Every widget loads for itself, so an error in one leaves the others alone.

## Your work

The summary starts with today's/overdue tasks, later deadlines this week, blocked tasks with visible blocker links, and owned open milestones. Each section reports complete server-side counts and has pagination when needed. Task states can be changed with the existing state selector. Milestone links open their confirmation and history dialog.

All previous tabs, project information, statistics, workload, priority/state charts, and activity remain available. Tasks without deadlines remain accessible through **Assigned**. Loading failures are not presented as an empty workload.

## Deployment and verification

Apply Django migration `0128_project_milestones` before deploying the updated web app. Removing this migration removes milestone plans and histories; export these before any rollback.

Run the milestone, template, portfolio, and existing project contract tests in the isolated Docker test stack. Run web Vitest, type checking, production build, i18n synchronization, Ruff, OxLint, formatting checks, and React Doctor. Browser acceptance must use a disposable workspace, not a productive project.

The new target-locale strings are machine-translated and should receive native-language review before release.
