"""Checks that patient records need a staff login. Run: python backend/test_auth.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
# Set before importing the app. The closed port keeps test data out of a real database.
os.environ["MONGO_URI"] = "mongodb://127.0.0.1:1/medikiosk_test"
os.environ["MK_DOCTOR_PASSWORD"] = "test-doctor-pass"
os.environ["MK_ADMIN_PASSWORD"] = ""

from app_mongo import app

client = app.test_client()


def sign_in(role, password):
    return client.post("/api/login", json={"role": role, "password": password})


# A kiosk patient can submit without an account.
assert client.post("/api/encounters", json={"patient": {"abha_id": "test"}}).status_code == 201

# Nothing that reads or signs records works without a token.
for method, url in [("get", "/api/encounters"), ("get", "/api/mongo/encounters"),
                    ("get", "/api/patients"), ("get", "/api/mongo/patients"),
                    ("put", "/api/encounters/x/approve"), ("post", "/api/ai/summarize-encounter")]:
    assert getattr(client, method)(url).status_code == 401, url
assert client.get("/api/encounters", headers={"Authorization": "Bearer forged"}).status_code == 401

# Wrong password is refused, and a role with no password set cannot be logged into.
assert sign_in("doctor", "wrong").status_code == 401
assert sign_in("admin", "").status_code == 503
assert sign_in("root", "x").status_code == 400

token = sign_in("doctor", "test-doctor-pass").get_json()["token"]
auth = {"Authorization": f"Bearer {token}"}
res = client.get("/api/encounters", headers=auth)
assert res.status_code == 200 and len(res.get_json()) == 1

# A sign-off succeeds only for a record that exists.
assert client.put("/api/encounters/nope/approve", headers=auth).status_code == 404
saved_id = client.get("/api/encounters", headers=auth).get_json()[0]["encounter_id"]
assert client.put(f"/api/encounters/{saved_id}/approve", headers=auth).status_code == 200

# A visit sent without an identity must not be given someone else's.
client.post("/api/encounters", json={"patient": {}})
saved = client.get("/api/encounters", headers=auth).get_json()[-1]
assert saved["abha_id"] == "" and saved["patient"] == {}

# Another website gets no permission to read responses.
res = client.get("/api/health", headers={"Origin": "https://evil.example"})
assert "Access-Control-Allow-Origin" not in res.headers

print("auth checks passed")
