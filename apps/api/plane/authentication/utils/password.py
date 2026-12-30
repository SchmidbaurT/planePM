# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from zxcvbn import zxcvbn

# Keep in sync with MIN_PASSWORD_LENGTH in packages/utils/src/auth.ts.
MIN_PASSWORD_LENGTH = 6

# Score at most this many characters from each end of the password, so the cost of
# scoring stays bounded. The password is fine if either window is fine.
ZXCVBN_MAX_LENGTH = 128

# zxcvbn only knows English lists. These are the German favourites, which
# digits at the end do not improve.
_NOTORIOUS = {"passwort", "qwertz", "hallo", "geheim", "schmidbaur", "schmidbaurpm"}


def is_password_strong(password):
    """
    The single password rule for every form, endpoint and command. The name is
    the one Plane uses, the rule is our own.

    SchmidbaurPM runs inside the company network, so there are no character
    class requirements. Only passwords from the top of every attacker's list,
    such as "123456", are refused. The rate limit on sign-in stays in place.
    """
    if not isinstance(password, str) or len(password.strip()) < MIN_PASSWORD_LENGTH:
        return False
    if password.casefold().rstrip("0123456789!.?") in _NOTORIOUS:
        return False
    windows = {password[:ZXCVBN_MAX_LENGTH], password[-ZXCVBN_MAX_LENGTH:]}
    return any(zxcvbn(window)["score"] >= 1 for window in windows)
