# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import uuid
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
from django.core.cache import cache
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from plane.authentication.utils.name_login import PLACEHOLDER_DOMAIN, clean_name, placeholder_email
from plane.authentication.utils.password import is_password_strong
from plane.db.models import Profile, User, Workspace, WorkspaceMember
from plane.license.bgtasks.telemetry_metrics import _collect_and_push_metrics
from plane.license.models import Instance, InstanceAdmin

pytestmark = [pytest.mark.contract, pytest.mark.django_db]
PASSWORD = "lackierer"


@pytest.fixture(autouse=True)
def clean_state(monkeypatch):
    for name in ("NAME_LOGIN_WORKSPACE", "NAME_LOGIN_ROLE", "ALLOW_USAGE_REPORTS"):
        monkeypatch.delenv(name, raising=False)
    cache.delete_pattern("throttle_authentication_*")
    yield
    cache.delete_pattern("throttle_authentication_*")


@pytest.fixture
def client():
    return Client(HTTP_USER_AGENT="Mozilla/5.0 Firefox/15.0.1")


def make_instance(done):
    return Instance.objects.create(
        instance_name="Test",
        instance_id=str(uuid.uuid4()),
        current_version="1.0.0",
        last_checked_at=timezone.now(),
        is_setup_done=done,
    )


@pytest.fixture
def instance():
    return make_instance(True)


def person(first="Jörg", last="Müller", email="j.mueller@example.com", password=PASSWORD):
    user = User.objects.create(email=email, username=uuid.uuid4().hex, first_name=first, last_name=last)
    user.set_password(password)
    user.save()
    return user


def answer(response):
    assert response.status_code == 302
    return urlparse(response.url).path, {key: value[0] for key, value in parse_qs(urlparse(response.url).query).items()}


def sign_in(client, name, password=PASSWORD, **more):
    return client.post(reverse("name-sign-in"), {"name": name, "password": password, **more})


def sign_up(client, first="Anna", last="Muster", password=PASSWORD):
    return client.post(reverse("name-sign-up"), {"first_name": first, "last_name": last, "password": password})


@pytest.mark.parametrize("password", ["lackierer", "Halle2", "schweissen", "x7!kQ2pa"])
def test_simple_passwords_are_accepted(password):
    assert is_password_strong(password)


@pytest.mark.parametrize(
    "password", ["", None, "kurz1", "      ", "123456", "password", "qwertz", "Passwort1", "schmidbaur"]
)
def test_too_short_or_notorious_passwords_are_refused(password):
    assert not is_password_strong(password)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("  Anna  Lena ", "Anna Lena"),
        ("Müller-Lüdenscheidt", "Müller-Lüdenscheidt"),
        ("O'Neill", "O'Neill"),
        ("Huber 2", "Huber 2"),
        ("", None),
        ("a@b.de", None),
        ("<b>x</b>", None),
        ("x" * 51, None),
    ],
)
def test_clean_name(value, expected):
    assert clean_name(value) == expected


def test_placeholder_email_is_unique_and_undeliverable():
    assert placeholder_email("Jörg", "Müller-Groß") == f"joerg.mueller-gross@{PLACEHOLDER_DOMAIN}"
    person(email=f"joerg.mueller@{PLACEHOLDER_DOMAIN}")
    assert placeholder_email("Jörg", "Müller") == f"joerg.mueller2@{PLACEHOLDER_DOMAIN}"
    assert placeholder_email("Иван", "Петров").endswith(f"@{PLACEHOLDER_DOMAIN}")


@pytest.mark.parametrize("name", ["Jörg Müller", "jörg müller", "  JÖRG   MÜLLER ", "J.Mueller@example.com"])
def test_sign_in_with_name_or_existing_email(client, instance, name):
    user = person()
    sign_in(client, name)
    assert client.session["_auth_user_id"] == str(user.pk)


def test_wrong_password_and_unknown_name_look_the_same(client, instance):
    person()
    wrong, unknown = answer(sign_in(client, "Jörg Müller", "falsch12")), answer(sign_in(client, "Nie Da"))
    assert wrong[1]["error_message"] == unknown[1]["error_message"] == "AUTHENTICATION_FAILED_SIGN_IN"
    # The address must not reveal the email behind a name.
    assert "email" not in wrong[1] and "example.com" not in str(wrong)
    assert "_auth_user_id" not in client.session


def test_sign_in_with_separate_name_fields(client, instance):
    user = person("Anna Lena", "Müller-Groß")
    url, name = reverse("name-sign-in"), {"first_name": "anna lena ", "last_name": " Müller-Groß"}
    path, params = answer(client.post(url, {**name, "password": "falsch12"}))
    assert path == "/" and params["first_name"] == "anna lena " and "name" not in params
    client.post(url, {**name, "password": PASSWORD})
    assert client.session["_auth_user_id"] == str(user.pk)
    assert answer(client.post(url, {"password": PASSWORD}))[1]["error_message"] == "REQUIRED_NAME_PASSWORD"


def test_two_people_with_one_name_need_their_email(client, instance):
    person()
    second = person(email="zweiter@example.com")
    assert answer(sign_in(client, "Jörg Müller"))[1]["error_message"] == "NAME_NOT_UNIQUE"
    sign_in(client, "zweiter@example.com")
    assert client.session["_auth_user_id"] == str(second.pk)


def test_bots_and_deactivated_people_stay_out(client, instance):
    bot = person("Bau", "Bot", "bot@example.com")
    User.objects.filter(pk=bot.pk).update(is_bot=True)
    gone = person("Weg", "Gegangen", "weg@example.com")
    User.objects.filter(pk=gone.pk).update(is_active=False, last_logout_time=timezone.now())
    assert answer(sign_in(client, "Bau Bot"))[1]["error_message"] == "AUTHENTICATION_FAILED_SIGN_IN"
    assert answer(sign_in(client, "Weg Gegangen"))[1]["error_message"] == "USER_ACCOUNT_DEACTIVATED"
    assert "_auth_user_id" not in client.session


def test_sign_in_is_rate_limited(client, instance):
    for _ in range(10):
        sign_in(client, "Nie Da")
    assert answer(sign_in(client, "Nie Da"))[1]["error_message"] == "RATE_LIMIT_EXCEEDED"


def test_no_redirect_to_other_sites(client, instance):
    person()
    assert urlparse(sign_in(client, "Jörg Müller", next_path="https://evil.example/x").url).netloc != "evil.example"
    _, params = answer(sign_in(client, "Jörg Müller", "falsch12", next_path="//evil.example"))
    assert "next_path" not in params


def test_registration_joins_the_only_workspace_as_guest(client, instance):
    owner = person()
    workspace = Workspace.objects.create(name="Schmidbaur", slug="schmidbaur", owner=owner)
    sign_up(client)
    user = User.objects.get(first_name="Anna", last_name="Muster")
    assert client.session["_auth_user_id"] == str(user.pk)
    assert (user.display_name, user.user_timezone) == ("Anna Muster", "Europe/Berlin")
    assert WorkspaceMember.objects.get(workspace=workspace, member=user).role == 5
    profile = Profile.objects.get(user=user)
    assert (profile.language, profile.is_onboarded, profile.last_workspace_id) == ("de", True, workspace.id)
    assert profile.start_of_the_week == Profile.MONDAY


def test_registration_role_and_workspace_can_be_configured(client, instance, monkeypatch):
    owner = person()
    Workspace.objects.create(name="Eins", slug="eins", owner=owner)
    second = Workspace.objects.create(name="Zwei", slug="zwei", owner=owner)
    monkeypatch.setenv("NAME_LOGIN_WORKSPACE", "zwei")
    monkeypatch.setenv("NAME_LOGIN_ROLE", "15")
    sign_up(client)
    member = WorkspaceMember.objects.get(member__first_name="Anna")
    assert (member.workspace_id, member.role) == (second.id, 15)


def test_admin_role_cannot_be_handed_out(client, instance, monkeypatch):
    Workspace.objects.create(name="Eins", slug="eins", owner=person())
    monkeypatch.setenv("NAME_LOGIN_ROLE", "20")
    sign_up(client)
    assert WorkspaceMember.objects.get(member__first_name="Anna").role == 5


def test_registration_guesses_no_workspace(client, instance):
    owner = person()
    for slug in ("eins", "zwei"):
        Workspace.objects.create(name=slug, slug=slug, owner=owner)
    sign_up(client)
    assert not WorkspaceMember.objects.filter(member__first_name="Anna").exists()
    profile = Profile.objects.get(user__first_name="Anna")
    assert not profile.is_onboarded and profile.onboarding_step["profile_complete"]


def test_registration_errors_return_to_the_form(client, instance):
    person()
    path, params = answer(sign_up(client, "jörg", "MÜLLER"))
    assert path == "/sign-up"
    assert params["error_message"] == "USER_ALREADY_EXIST"
    assert params["first_name"] == "jörg"
    assert answer(sign_up(client, password="123456"))[1]["error_message"] == "PASSWORD_TOO_WEAK"
    assert answer(sign_up(client, last=""))[1]["error_message"] == "REQUIRED_NAME_PASSWORD"
    assert User.objects.count() == 1


def test_registration_respects_the_switch(client, instance):
    with patch("plane.authentication.adapter.base.get_configuration_value", return_value=("0",)):
        assert answer(sign_up(client))[1]["error_message"] == "SIGNUP_DISABLED"
    assert not User.objects.exists()


def test_setup_needs_only_name_and_password(client):
    instance = make_instance(False)
    url = "/api/instances/admins/sign-up/"
    data = {"first_name": "Tobias", "last_name": "Schmidbaur", "password": PASSWORD, "is_telemetry_enabled": "True"}
    path, params = answer(client.post(url, data))
    assert path.endswith("/general/") and not params
    instance.refresh_from_db()
    assert instance.is_setup_done and instance.is_telemetry_enabled is False
    admin = InstanceAdmin.objects.get().user
    assert admin.display_name == "Tobias Schmidbaur"

    other = Client(HTTP_USER_AGENT="Mozilla/5.0")
    signin = "/api/instances/admins/sign-in/"
    path, _ = answer(other.post(signin, {"first_name": "tobias", "last_name": "schmidbaur", "password": PASSWORD}))
    assert path.endswith("/general/")
    _, params = answer(other.post(signin, {"name": "Tobias Schmidbaur", "password": "falsch12"}))
    assert params["error_message"] == "ADMIN_AUTHENTICATION_FAILED" and "email" not in params


def test_people_without_admin_rights_stay_out(client, instance):
    person()
    _, params = answer(client.post("/api/instances/admins/sign-in/", {"name": "Jörg Müller", "password": PASSWORD}))
    assert params["error_message"] == "ADMIN_AUTHENTICATION_FAILED"
    assert params["name"] == "Jörg Müller" and "email" not in params


def test_admin_sign_in_is_rate_limited(client, instance):
    url = "/api/instances/admins/sign-in/"
    for _ in range(10):
        client.post(url, {"name": "Nie Da", "password": "falsch12"})
    _, params = answer(client.post(url, {"name": "Nie Da", "password": "falsch12"}))
    assert params["error_message"] == "RATE_LIMIT_EXCEEDED"


def test_usage_is_never_reported_even_if_it_was_switched_on(instance):
    Instance.objects.update(is_telemetry_enabled=True)
    with patch("plane.license.bgtasks.telemetry_metrics._create_otlp_metric_exporter") as exporter:
        _collect_and_push_metrics()
    exporter.assert_not_called()
