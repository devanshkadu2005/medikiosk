# MediKiosk

Patient intake kiosk for a clinic: the patient describes the problem, the doctor gets it in a queue.

This is a hackathon prototype. Use made-up patient data only.

## Run it locally

Needs Node, Python 3 and (optionally) MongoDB. Without MongoDB, records are kept in memory and lost on restart.

```powershell
npm ci
```

```powershell
python -m venv .venv; .\.venv\Scripts\python -m pip install -r backend/requirements.txt
```

```powershell
Copy-Item .env.example .env
```

Set `MK_DOCTOR_PASSWORD` and `MK_ADMIN_PASSWORD` in `.env`, then start the two servers in separate terminals:

```powershell
.\.venv\Scripts\python backend/app_mongo.py
```

```powershell
npm run dev
```

Open http://localhost:5173. The doctor portal is at `/doctor` and the admin portal at `/admin`.

## Limits

- One shared password per staff role, not individual accounts.
- Patient sign-in is a demo: it does not verify who the patient is.
- No HTTPS. Do not expose it to a network.
