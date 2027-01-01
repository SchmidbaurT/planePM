# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Has the live server draw a PDF. It is the one with the fonts and the library for that."""

import requests
from django.conf import settings


class PdfUnavailable(Exception):
    """The service that creates the PDF does not answer or could not do it"""


def request_pdf(path, body):
    if not settings.LIVE_INTERNAL_URL:
        raise PdfUnavailable("LIVE_INTERNAL_URL is not set")
    try:
        response = requests.post(
            f"{settings.LIVE_INTERNAL_URL.rstrip('/')}/{path}/",
            json=body,
            headers={"live-server-secret-key": settings.LIVE_SERVER_SECRET_KEY},
            timeout=60,
        )
    except requests.RequestException as error:
        raise PdfUnavailable(str(error)) from error
    if response.status_code != 200 or not response.content.startswith(b"%PDF"):
        raise PdfUnavailable(f"The live server answered with {response.status_code}")
    return response.content
