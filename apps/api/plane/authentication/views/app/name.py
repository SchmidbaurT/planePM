# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
from urllib.parse import urlencode

# Django imports
from django.http import HttpResponseRedirect
from django.views import View

# Module imports
from plane.authentication.adapter.error import AUTHENTICATION_ERROR_CODES, AuthenticationException
from plane.authentication.provider.credentials.email import EmailProvider
from plane.authentication.rate_limit import throttle_auth_redirect
from plane.authentication.utils.host import base_host
from plane.authentication.utils.login import user_login
from plane.authentication.utils.name_login import clean_name, find_users, placeholder_email, set_up_person
from plane.authentication.utils.redirection_path import get_redirection_path
from plane.authentication.utils.user_auth_workflow import post_user_auth_workflow
from plane.license.models import Instance
from plane.utils.path_validator import get_safe_redirect_url, validate_next_path


def _error(code):
    return AuthenticationException(error_code=AUTHENTICATION_ERROR_CODES[code], error_message=code)


class _NameView(View):
    page = ""

    def failed(self, request, exc, **fields):
        # Only what the visitor typed goes back into the address. The payload of
        # the exception holds the email address that belongs to the account.
        params = {"error_code": exc.error_code, "error_message": exc.error_message, **fields}
        next_path = validate_next_path(request.POST.get("next_path"))
        if next_path:
            params["next_path"] = next_path
        base_url = base_host(request=request, is_app=True).rstrip("/")
        return HttpResponseRedirect(f"{base_url}{self.page}?{urlencode(params)}")

    def check_instance(self):
        instance = Instance.objects.first()
        if instance is None or not instance.is_setup_done:
            raise _error("INSTANCE_NOT_CONFIGURED")

    def signed_in(self, request, user):
        user_login(request=request, user=user, is_app=True)
        url = get_safe_redirect_url(
            base_url=base_host(request=request, is_app=True),
            next_path=request.POST.get("next_path") or get_redirection_path(user=user),
            params={},
        )
        return HttpResponseRedirect(url)


class NameSignInEndpoint(_NameView):
    page = "/"

    @throttle_auth_redirect(is_app=True)
    def post(self, request):
        # Two fields for the name, or one that holds the email address.
        first_name, last_name = request.POST.get("first_name", ""), request.POST.get("last_name", "")
        name = request.POST.get("name", "").strip()
        typed = {"name": name[:255]} if name else {"first_name": first_name[:80], "last_name": last_name[:80]}
        name = name or f"{first_name} {last_name}".strip()
        password = request.POST.get("password", "")
        try:
            self.check_instance()
            if not name or not password:
                raise _error("REQUIRED_NAME_PASSWORD")
            people = find_users(name)
            # Accounts created before this form may share a name.
            if len(people) > 1:
                raise _error("NAME_NOT_UNIQUE")
            # One message for both cases, so the form does not list who has an account.
            if not people or not people[0].check_password(password):
                raise _error("AUTHENTICATION_FAILED_SIGN_IN")
            provider = EmailProvider(
                request=request, key=people[0].email, code=password, callback=post_user_auth_workflow
            )
            return self.signed_in(request, provider.authenticate())
        except AuthenticationException as exc:
            return self.failed(request, exc, **typed)


class NameSignUpEndpoint(_NameView):
    page = "/sign-up"

    @throttle_auth_redirect(is_app=True)
    def post(self, request):
        first_name, last_name = request.POST.get("first_name", ""), request.POST.get("last_name", "")
        password = request.POST.get("password", "")
        try:
            self.check_instance()
            first, last = clean_name(first_name), clean_name(last_name)
            if not first or not last or not password:
                raise _error("REQUIRED_NAME_PASSWORD")
            if find_users(f"{first} {last}"):
                raise _error("USER_ALREADY_EXIST")
            provider = EmailProvider(
                request=request,
                key=placeholder_email(first, last),
                code=password,
                is_signup=True,
                callback=post_user_auth_workflow,
            )
            user = provider.authenticate()
            set_up_person(user, first, last)
            return self.signed_in(request, user)
        except AuthenticationException as exc:
            return self.failed(request, exc, first_name=first_name[:80], last_name=last_name[:80])
