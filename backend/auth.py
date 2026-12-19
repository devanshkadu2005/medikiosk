"""Staff login for the doctor and admin portals.

Passwords come from the environment, so none is ever committed, and a portal with
no password set cannot be logged into. A successful login returns a signed token
that expires; staff-only routes check it on every request.

There is one shared password per role, not one account per person.
"""
import hmac
import os
import secrets
import time
from functools import wraps

from flask import jsonify, request
from itsdangerous import BadSignature, URLSafeTimedSerializer

ROLES = ("doctor", "admin")
TOKEN_SECONDS = 8 * 60 * 60  # about one OPD shift

# Without MK_SECRET_KEY a new key is made on each start, which logs staff out.
_serializer = URLSafeTimedSerializer(os.environ.get("MK_SECRET_KEY") or secrets.token_hex(32))


def _password_for(role):
    return os.environ.get(f"MK_{role.upper()}_PASSWORD", "")


def login():
    """Body of POST /api/login."""
    data = request.get_json(silent=True) or {}
    role = data.get("role")
    if role not in ROLES:
        return jsonify(success=False, error="Unknown role"), 400

    expected = _password_for(role)
    if not expected:
        return jsonify(success=False,
                       error=f"Staff login is off. Set MK_{role.upper()}_PASSWORD in .env"), 503

    # compare_digest takes the same time however much of the guess is right.
    if not hmac.compare_digest(expected.encode(), str(data.get("password", "")).encode()):
        time.sleep(1)  # slows guessing; add a lockout if this is ever exposed to a network
        return jsonify(success=False, error="Wrong password"), 401

    return jsonify(success=True, token=_serializer.dumps({"role": role})), 200


def staff_only(*roles):
    """Allow a route only with a valid token for one of the given roles."""
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            token = request.headers.get("Authorization", "").removeprefix("Bearer ")
            try:
                role = _serializer.loads(token, max_age=TOKEN_SECONDS)["role"]
            except BadSignature:  # also raised for an expired token
                return jsonify(success=False, error="Staff login required"), 401
            if role not in roles:
                return jsonify(success=False, error="Not allowed for this role"), 403
            return view(*args, **kwargs)
        return wrapped
    return decorator
