# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from zxcvbn import zxcvbn

# Keep in sync with MIN_PASSWORD_LENGTH in packages/utils/src/auth.ts.
MIN_PASSWORD_LENGTH = 6

# zxcvbn only knows English lists. These are the German favourites, which
# digits at the end do not improve.
_NOTORIOUS = {"passwort", "qwertz", "hallo", "geheim", "schmidbaur", "schmidbaurpm"}


def is_password_acceptable(password):
    """
    The single password rule for every form, endpoint and command.

    SchmidbaurPM runs inside the company network, so there are no character
    class requirements. Only passwords from the top of every attacker's list,
    such as "123456", are refused. The rate limit on sign-in stays in place.
    """
    if not isinstance(password, str) or len(password.strip()) < MIN_PASSWORD_LENGTH:
        return False
    if password.casefold().rstrip("0123456789!.?") in _NOTORIOUS:
        return False
    # zxcvbn is slow on very long input and the start is enough to judge it.
    return zxcvbn(password[:72])["score"] >= 1
