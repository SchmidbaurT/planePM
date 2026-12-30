# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django import template

from plane.utils.branding import APP_NAME, get_brand_logo_url

register = template.Library()


@register.simple_tag
def brand_name():
    return APP_NAME


@register.simple_tag
def brand_logo_url():
    return get_brand_logo_url()
