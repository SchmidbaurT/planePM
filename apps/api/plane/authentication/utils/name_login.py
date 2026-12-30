# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Sign-in and registration with first name, last name and password.

Accounts still need a unique email address internally. People who register by
name get a placeholder below ".invalid", a domain that can never receive mail.
"""

# Python imports
import os
import re
import unicodedata
import uuid

# Module imports
from plane.db.models import Profile, User, Workspace, WorkspaceMember
from plane.utils.cache import invalidate_cache_directly

PLACEHOLDER_DOMAIN = "intern.invalid"
MAX_NAME_LENGTH = 50
GUEST, MEMBER = 5, 15

_NAME = re.compile(r"[^\W\d_][\w .'’\-]*")
_GERMAN = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"})


def clean_name(value):
    """Trimmed name with single spaces, or None if it is not a usable name."""
    name = " ".join(unicodedata.normalize("NFC", str(value or "")).split())
    return name if len(name) <= MAX_NAME_LENGTH and _NAME.fullmatch(name) else None


def _key(value):
    return " ".join(unicodedata.normalize("NFC", str(value or "")).split()).casefold()


def find_users(login):
    """
    Active or deactivated people matching "First Last", or an email address.

    Compared in Python because the case folding of umlauts in PostgreSQL depends
    on the collation of the installation.
    """
    if "@" in str(login or ""):
        return list(User.objects.filter(email=_key(login), is_bot=False))
    wanted = _key(login)
    if not wanted:
        return []
    people = User.objects.filter(is_bot=False).values_list("id", "first_name", "last_name")
    ids = [pk for pk, first, last in people if _key(f"{first} {last}") == wanted]
    return list(User.objects.filter(id__in=ids))


def _slug(value):
    text = unicodedata.normalize("NFKD", _key(value).translate(_GERMAN))
    return re.sub(r"[^a-z0-9]+", "-", text.encode("ascii", "ignore").decode()).strip("-")


def placeholder_email(first_name, last_name):
    base = ".".join(part for part in (_slug(first_name), _slug(last_name)) if part) or uuid.uuid4().hex
    candidate, number = f"{base}@{PLACEHOLDER_DOMAIN}", 1
    while User.objects.filter(email=candidate).exists():
        number += 1
        candidate = f"{base}{number}@{PLACEHOLDER_DOMAIN}"
    return candidate


def _company_workspace():
    """The configured workspace, else the only one there is, else none."""
    slug = os.environ.get("NAME_LOGIN_WORKSPACE", "").strip()
    configured = Workspace.objects.filter(slug=slug).first() if slug else None
    if configured:
        return configured
    candidates = list(Workspace.objects.all()[:2])
    return candidates[0] if len(candidates) == 1 else None


def set_up_person(user, first_name, last_name, join_workspace=True):
    """Fill in what the registration form does not ask for."""
    user.first_name = first_name
    user.last_name = last_name
    user.display_name = f"{first_name} {last_name}"
    user.user_timezone = "Europe/Berlin"
    user.save(update_fields=["first_name", "last_name", "display_name", "user_timezone"])

    profile, _ = Profile.objects.get_or_create(user=user)
    profile.language = "de"
    profile.start_of_the_week = Profile.MONDAY
    # The name is known already, so the profile question is skipped.
    profile.onboarding_step = {**profile.onboarding_step, "profile_complete": True}

    workspace = _company_workspace() if join_workspace else None
    if workspace:
        # A guest sees no project until an admin adds them or raises the role.
        role = MEMBER if os.environ.get("NAME_LOGIN_ROLE") == str(MEMBER) else GUEST
        WorkspaceMember.objects.get_or_create(workspace=workspace, member=user, defaults={"role": role})
        invalidate_cache_directly(
            path=f"/api/workspaces/{workspace.slug}/members/", url_params=False, user=False, multiple=True
        )
        profile.last_workspace_id = workspace.id
        profile.is_onboarded = True
        profile.is_tour_completed = True
        profile.onboarding_step = {
            "profile_complete": True,
            "workspace_create": True,
            "workspace_invite": True,
            "workspace_join": True,
        }
    profile.save()
    return workspace
